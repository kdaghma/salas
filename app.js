// Assistant de salle
// Voix -> texte (Voxtral) -> actions (Mistral Small) -> droits du poste (comptes.js)
// -> règles du service (logique.js) -> écran + oreillette (filtrée selon le poste)
import {
  parserCSV, etatInitial, migrerEtat, carteCompacte, appliquerActions, marquerPret, fermerTable, tableExiste,
  encaisser, totalTable, statistiques, exportCSV, MODES_PAIEMENT,
} from "./logique.js";
import {
  DROITS, ECOUTES, DIRECTEUR, DELAIS_VERROUILLAGE, equipeInitiale, migrerEquipe, roleDe, peut, entend, vuesAutorisees, filtrerActions,
  installer, enregistrerRole, supprimerRole, enregistrerCompte, supprimerCompte, enregistrerReglages, pinValide, longueurPin,
  changerMonPin, reinitialiserPin, noterSecurite, genererCodeSecours, codeSecoursNormalise,
} from "./comptes.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const montant = (n) => (n == null ? "" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

const ICONE_MOINS = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const ICONE_PLUS = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5v7M2.5 6h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const ICONE_X = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2L2 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
// Teintes sourdes, une par catégorie, dans l'ordre de la carte : classes .t0 à .t9 de styles.css
const NB_TEINTES = 10;
const TAILLE_MAX_CSV = 1024 * 1024; // 1 Mo

// ---------- Stockage local (sur cet appareil uniquement ; partage entre appareils = jour 3) ----------
const lire = (cle, defaut) => { try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

let etat = migrerEtat(lire("etat", null) || etatInitial());
let fil = lire("fil", []);                       // journal du service
let equipe = migrerEquipe(lire("equipe", null) || equipeInitiale());
let securite = lire("securite", []);              // journal de sécurité (connexions, échecs, équipe)
let verrous = lire("verrous", {});                // échecs de code PIN, par compte
let tableCourante = lire("tableCourante", null);  // table affichée dans le ticket
let categorieActive = lire("categorie", null);
// Produits en liste (téléphone) ou en tuiles (tablette) : choix gardé sur l'appareil
let affichage = lire("affichage", null) || (matchMedia("(max-width: 860px)").matches ? "liste" : "tuiles");
let moi = null;                                   // compte connecté (jamais gardé après rechargement)
let vueActive = "service";
let produitEnSuspens = null;                      // produit touché avant d'avoir choisi une table
let fermetureDemandee = null;                     // second appui pour fermer une table
let annulationDemandee = null;                    // second appui pour tout annuler

// Ancienne version : le code d'accès était rangé à part
if (!equipe.reglages.codeServeur && lire("code", "")) equipe.reglages.codeServeur = lire("code", "");

function sauver() {
  ecrire("etat", etat);
  ecrire("fil", fil.slice(0, 80));
  ecrire("tableCourante", tableCourante);
  ecrire("categorie", categorieActive);
}
const sauverEquipe = () => ecrire("equipe", equipe);
function noter(type, detail, par = moi?.nom) {
  securite = noterSecurite(securite, { type, detail, par });
  ecrire("securite", securite);
}

const role = () => roleDe(equipe, moi);
const autorise = (droit) => peut(role(), droit);
const produit = (id) => etat.produits.find((p) => p.id === id);
const categories = () => [...new Set(etat.produits.map((p) => p.categorie))];
const teinte = (categorie) => "t" + (Math.max(0, categories().indexOf(categorie)) % NB_TEINTES);
const table = () => (tableExiste(etat, tableCourante) ? etat.tables[tableCourante] : null);

// ---------- Codes PIN : PBKDF2 avec sel aléatoire (jamais stockés en clair) ----------
const ITERATIONS = 150000;
const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deB64 = (texte) => Uint8Array.from(atob(texte), (c) => c.charCodeAt(0));

async function deriver(pin, sel, iterations) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations }, cle, 256);
}

async function hacherPin(pin) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(sel)}$${b64(await deriver(pin, sel, ITERATIONS))}`;
}

async function verifierPin(pin, stocke) {
  const [algo, iterations, sel, attendu] = String(stocke || "").split("$");
  if (algo !== "pbkdf2") return false;
  const obtenu = new Uint8Array(await deriver(pin, deB64(sel), Number(iterations)));
  const ref = deB64(attendu);
  let diff = obtenu.length ^ ref.length;
  for (let i = 0; i < Math.min(obtenu.length, ref.length); i++) diff |= obtenu[i] ^ ref[i];
  return diff === 0;
}

// Après 5 échecs : attente de 30 s, doublée à chaque nouvel échec (15 min au plus)
const attenteRestante = (id) => Math.max(0, (verrous[id]?.jusqua || 0) - Date.now());
function noterEchec(id) {
  const v = verrous[id] || { echecs: 0, jusqua: 0 };
  v.echecs += 1;
  if (v.echecs >= 5) v.jusqua = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (v.echecs - 5));
  verrous[id] = v;
  ecrire("verrous", verrous);
}
function effacerEchecs(id) { delete verrous[id]; ecrire("verrous", verrous); }

// ---------- Appels serveur ----------
async function appeler(chemin, options) {
  const rep = await fetch(chemin, { ...options, headers: { ...(options.headers || {}), "X-Code-Acces": equipe.reglages.codeServeur } });
  let data = {};
  try { data = await rep.json(); } catch { /* réponse vide */ }
  if (!rep.ok) throw new Error(data.erreur || "erreur " + rep.status);
  return data;
}

// ---------- Traitement d'une phrase ----------
async function traiterPhrase(texte, origine = "voix") {
  texte = texte.trim().slice(0, 500);
  if (!texte) return;
  ajouterAuFil({ type: "entendu", texte: `${origine === "voix" ? "Entendu" : "Tapé"} : « ${texte} »` });
  $("derniere-phrase").textContent = `« ${texte} »`;
  if (!etat.produits.length) {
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
        texte, carte: carteCompacte(etat), tables: Object.keys(etat.tables),
        vocabulaire: equipe.reglages.vocabulaire ? equipe.reglages.vocabulaire.split("\n") : [],
      }),
    });
    // Une correction sans numéro (« non, pas un mojito, un spritz ») porte sur la table affichée
    const completees = (actions || []).map((a) => (a.type === "remplacer" && !a.table && tableCourante ? { ...a, table: tableCourante } : a));
    const { autorisees, messages: refus } = filtrerActions(completees, role());
    const resultat = appliquerActions(etat, autorisees, undefined, moi?.nom);
    etat = resultat.etat;
    // Le ticket affiché suit la dernière table dont on a parlé
    const avecTable = [...autorisees].reverse().find((a) => tableExiste(etat, String(a.table ?? "").trim()));
    if (avecTable) tableCourante = String(avecTable.table).trim();
    annoncer([...refus, ...resultat.messages]);
    statut(`Compris en ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    statut("Erreur : " + e.message);
  }
  sauver();
  rendre();
}

// L'oreillette ne dit que ce que ce poste doit entendre (réglé par le directeur).
// manuel = action faite au doigt : en plus, seulement l'important (priorités 1 et 2).
function annoncer(messages, { manuel = false } = {}) {
  for (const m of messages) ajouterAuFil({ type: "message", priorite: m.priorite, texte: m.texte, categorie: m.categorie });
  const aDire = messages.filter((m) => entend(role(), m.categorie) && (!manuel || m.priorite <= 2));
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

function statut(texte) {
  $("statut").textContent = texte;
  $("statut").classList.toggle("ok", texte.startsWith("Compris"));
}

// Toute action faite à la main passe aussi par le contrôle des droits
function appliquerEtAnnoncer(actions, options = { manuel: true }) {
  const { autorisees, messages: refus } = filtrerActions(actions, role());
  const resultat = appliquerActions(etat, autorisees, undefined, moi?.nom);
  etat = resultat.etat;
  annoncer([...refus, ...resultat.messages], options);
  rendre();
}

function refuser(droit) {
  const nom = DROITS.find((d) => d.id === droit)?.nom || droit;
  annoncer([{ priorite: 2, texte: `${nom} : non autorisé pour ${role()?.nom || "ce poste"}.`, categorie: "systeme" }], { manuel: true });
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
  if (!moi) return;
  if (tableCourante && !tableExiste(etat, tableCourante)) tableCourante = null;
  rendreFil(); rendreCaisse(); rendreTicket(); rendreSalle(); rendreBons("bar"); rendreBons("cuisine"); rendreCarte(); rendreCompteurs(); rendreEquipe();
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
    : `<li class="vide">Rien pour le moment.</li>`;
}

function rendreCaisse() {
  const cats = categories();
  if (!cats.includes(categorieActive)) categorieActive = cats[0] || null;
  $("rail").innerHTML = cats.map((c) =>
    `<button data-categorie="${esc(c)}" class="${teinte(c)} ${c === categorieActive ? "actif" : ""}"><span class="pastille"></span>${esc(c)}${c === categorieActive ? ` <span class="nb num">(${etat.produits.filter((p) => p.categorie === c).length})</span>` : ""}</button>`
  ).join("");

  if (!etat.produits.length) {
    $("titre-categorie").textContent = "Carte";
    $("nb-categorie").textContent = "";
    $("tuiles").innerHTML = `<div class="vide pleine">Aucune carte chargée.${autorise("carte") ? `<br><br><button class="btn" data-aller="carte">Importer la carte</button>` : ""}</div>`;
    return;
  }

  const t = table();
  const allergies = t?.allergies || [];
  const produits = etat.produits.filter((p) => p.categorie === categorieActive);
  $("titre-categorie").textContent = categorieActive;
  $("nb-categorie").textContent = pluriel(produits.length, "produit");
  $("tuiles").classList.toggle("en-liste", affichage === "liste");
  $("bascule-vue").querySelectorAll("button").forEach((b) => b.classList.toggle("actif", b.dataset.affichage === affichage));
  // Quantité encore à envoyer, par produit, pour la table affichée (boutons − et +)
  const enAttente = (id) => (t ? t.enAttente.filter((l) => l.produitId === id).reduce((s, l) => s + l.quantite, 0) : 0);
  const peutAjouter = autorise("commander");
  const peutRetirer = autorise("annuler");

  $("tuiles").innerHTML = produits.map((p) => {
    const epuise = etat.epuises.includes(p.id);
    const conflit = p.allergenes.filter((a) => allergies.includes(a));
    const etiquette = epuise
      ? `<span class="etiquette">Épuisé</span>`
      : conflit.length ? `<span class="etiquette alerte">${esc(conflit.join(", "))}</span>` : "";
    const q = enAttente(p.id);
    const prix = p.prix != null ? `${montant(p.prix)} €` : "";
    const pas = `<span class="pas">
        ${peutRetirer ? `<button type="button" data-moins="${esc(p.id)}" aria-label="Retirer un ${esc(p.nom)}">${ICONE_MOINS}</button>` : ""}
        <span class="num">${q}</span>
        ${peutAjouter ? `<button type="button" data-plus="${esc(p.id)}" aria-label="Ajouter un ${esc(p.nom)}">${ICONE_PLUS}</button>` : ""}
      </span>`;
    const formats = p.formats.length > 1 ? `<span class="formats">${esc(p.formats.join(" · "))}</span>` : "";
    // Une div (et non un bouton) : elle contient les boutons − et +, et un bouton ne peut pas en contenir d'autres
    const attributs = `class="tuile ${teinte(p.categorie)} ${epuise ? "epuise" : ""} ${q ? "choisi" : ""}" data-produit="${esc(p.id)}" role="button" tabindex="0"`;
    if (affichage === "liste") {
      return `<div ${attributs}>
        <span class="lp-texte">
          <span class="nom">${esc(p.nom)}${etiquette}</span>
          <span class="pied num">${esc(p.id)}${q && prix ? `<i>|</i><b>${prix}</b>` : ""}${formats}</span>
        </span>
        <span class="lp-fin">${q ? pas : `<b class="num">${prix}</b>`}</span>
      </div>`;
    }
    return `<div ${attributs}>
      ${etiquette}
      ${q ? `<span class="badge num">${q}</span>` : ""}
      <span class="nom">${esc(p.nom)}${formats}</span>
      <span class="pied num"><span>${esc(p.id)}</span><b>${montant(p.prix)}</b></span>
    </div>`;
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
      ${l.aPreciser && autorise("commander") ? `<button class="preciser" data-preciser="${esc(l.produitId)}">Préciser : ${esc(p?.formats.join(" ou ") || "format")}</button>` : ""}
      ${l.alerte ? `<div class="detail alerte">Allergène : ${esc(l.alerte.join(", "))}${l.confirme ? " · vérifié" : ""}</div>` : ""}
    </div>
    <span class="prix num">${p?.prix != null ? montant(p.prix * quantite) : ""}</span>
    ${autorise("annuler") ? `<button class="suppr" data-annuler="${esc(l.produitId)}" aria-label="Annuler ${esc(l.nom)}">${ICONE_X}</button>` : "<span></span>"}
  </div>`;
}

function rendreTicket() {
  const t = table();
  $("nom-table").textContent = t ? `Table ${t.numero}` : "Choisir une table";
  $("meta-table").textContent = t ? [t.couverts ? pluriel(t.couverts, "couvert") : "", heure(t.ouverteA)].filter(Boolean).join(" · ") : "";

  const zoneAllergies = $("allergies-table");
  zoneAllergies.hidden = !t?.allergies.length;
  if (t?.allergies.length) zoneAllergies.innerHTML = `Allergies ${t.allergies.map((a) => `<span class="tag">${esc(a)}</span>`).join("")}`;

  const zoneActions = $("actions-table");
  if (!t) {
    $("lignes-table").innerHTML = `<div class="pt-vide"><b>Aucune table sélectionnée</b><span>Touchez ou dites : « Table 52, 4 personnes »</span></div>`;
    $("detail-total").textContent = "Touchez ou dites : « Table 52, 4 personnes »";
    $("btn-ouvrir-table").hidden = !autorise("commander");
    $("total-table").textContent = montant(0) + " €";
    zoneActions.innerHTML = autorise("commander") ? `<button class="principal" data-ouvrir>Ouvrir une table</button>` : "";
    zoneActions.hidden = !zoneActions.innerHTML;
    return;
  }

  $("btn-ouvrir-table").hidden = true;
  const toutes = [...t.enAttente, ...t.envoyees];
  $("lignes-table").innerHTML = toutes.length
    ? (t.enAttente.length ? `<div class="groupe">À envoyer</div>${grouper(t.enAttente).map((g) => ligneHTML(g, false)).join("")}` : "") +
      (t.envoyees.length ? `<div class="groupe">Envoyé</div>${grouper(t.envoyees).map((g) => ligneHTML(g, true)).join("")}` : "")
    : `<div class="pt-vide"><b>Pas encore de commande</b><span>Touchez un produit ou parlez.</span></div>`;

  const articles = toutes.reduce((s, l) => s + l.quantite, 0);
  const total = toutes.reduce((s, l) => s + (produit(l.produitId)?.prix || 0) * l.quantite, 0);
  const annuler = annulationDemandee === t.numero;
  $("detail-total").innerHTML = !articles ? "" : pluriel(articles, "article") + (autorise("annuler_tout")
    ? ` · <button class="tout-annuler ${annuler ? "confirmer" : ""}" data-tout-annuler>${annuler ? "Confirmer : tout annuler" : "Tout annuler"}</button>`
    : "");
  $("total-table").textContent = montant(total) + " €";

  const nbAEnvoyer = t.enAttente.reduce((s, l) => s + l.quantite, 0);
  const aConfirmer = t.enAttente.some((l) => l.alerte && !l.confirme);
  const fermer = fermetureDemandee === t.numero;
  zoneActions.innerHTML = [
    autorise("fermer_table") ? `<button class="${fermer ? "danger" : ""}" data-fermer-table>${fermer ? "Confirmer la fermeture" : "Fermer la table"}</button>` : "",
    autorise("encaisser") && t.envoyees.length ? `<button data-addition>Addition</button>` : "",
    aConfirmer && autorise("confirmer_allergie") ? `<button class="danger" data-confirmer>Allergie vérifiée</button>` : "",
    autorise("envoyer") ? `<button class="principal" data-envoyer ${nbAEnvoyer ? "" : "disabled"}>Envoyer${nbAEnvoyer ? ` (${nbAEnvoyer})` : ""}</button>` : "",
  ].join("");
  zoneActions.hidden = !zoneActions.innerHTML;
}

function rendreSalle() {
  const tables = Object.values(etat.tables).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
  const couverts = tables.reduce((s, t) => s + (t.couverts || 0), 0);
  const encaisse = autorise("encaisser") && etat.encaissements.length ? `Encaissé ${montant(statistiques(etat).ca)} €` : "";
  $("resume-salle").textContent = [tables.length ? `${pluriel(tables.length, "table")} · ${pluriel(couverts, "couvert")}` : "", encaisse].filter(Boolean).join(" · ");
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
    : `<p class="vide pleine">Aucune table ouverte. Dites « table 52, 4 personnes ».</p>`;
}

function rendreBons(destination) {
  if (!moi) return;
  const bons = etat.tickets
    .filter((t) => t.destination === destination)
    .sort((a, b) => (a.statut === b.statut ? a.heure.localeCompare(b.heure) : a.statut === "pret" ? 1 : -1));
  const aFaire = bons.filter((b) => b.statut !== "pret").length;
  const peutMarquer = autorise("bons_" + destination);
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
          ${pret ? `<div class="pret-le num">Prêt à ${heure(t.pretA)}</div>` : peutMarquer ? `<button class="pret-btn" data-pret="${esc(t.id)}">Prêt</button>` : ""}
        </article>`;
      }).join("")
    : `<p class="vide pleine">Aucun bon pour le moment.</p>`;
}

function rendreCarte() {
  $("bloc-import").hidden = !autorise("carte");
  const ruptures = autorise("ruptures");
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
          <td class="droite">${ruptures ? `<button class="btn petit ${epuise ? "principal" : ""}" data-epuise="${esc(p.id)}">${epuise ? "Remettre en vente" : "Épuisé"}</button>` : epuise ? `<span class="doux">Épuisé</span>` : ""}</td>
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

// ---------- Équipe (directeur uniquement) ----------
const nomDroit = (id) => DROITS.find((d) => d.id === id)?.nom || id;
const nomEcoute = (id) => ECOUTES.find((e) => e.id === id)?.nom || id;

function rendreEquipe() {
  if (role()?.id !== DIRECTEUR) return;
  const comptes = [...equipe.comptes].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  $("resume-equipe").textContent = `${pluriel(comptes.length, "compte")} · ${pluriel(equipe.roles.length, "type")} de poste`;
  $("liste-comptes").innerHTML = `<tr><th>Nom</th><th>Type de poste</th><th></th></tr>` + comptes.map((c) => `
    <tr>
      <td><div class="nom">${esc(c.nom)}${c.id === moi.id ? ` <span class="doux">(vous)</span>` : ""}</div></td>
      <td class="doux">${esc(roleDe(equipe, c)?.nom || "—")}</td>
      <td class="droite"><button class="btn petit" data-modifier-compte="${esc(c.id)}">Modifier</button></td>
    </tr>`).join("");
  $("liste-roles").innerHTML = equipe.roles.map((r) => {
    const n = equipe.comptes.filter((c) => c.roleId === r.id).length;
    const droits = r.id === DIRECTEUR ? "Tous les droits, plus l'équipe et les réglages" : r.droits.map(nomDroit).join(" · ") || "Aucun droit";
    return `<article class="poste">
      <header><strong>${esc(r.nom)}</strong><span class="doux">${pluriel(n, "compte")}</span></header>
      <p class="poste-titre">Droits</p><p>${esc(droits)}</p>
      <p class="poste-titre">Entend dans l'oreillette</p><p>${esc(r.ecoute.map(nomEcoute).join(" · ") || "Rien (sauf les messages système)")}</p>
      <button class="btn petit" data-modifier-role="${esc(r.id)}">Modifier</button>
    </article>`;
  }).join("");
  if (document.activeElement !== $("reglage-code")) $("reglage-code").value = "";
  $("etat-code").textContent = equipe.reglages.codeServeur ? "Code enregistré sur cet appareil." : "Aucun code : la voix ne fonctionnera pas.";
  const delai = equipe.reglages.verrouillageMinutes;
  $("reglage-verrouillage").innerHTML = DELAIS_VERROUILLAGE.map((m) =>
    `<option value="${m}" ${m === delai ? "selected" : ""}>${m ? `${m} minutes` : "Jamais"}</option>`).join("");
  if (document.activeElement !== $("reglage-vocabulaire")) $("reglage-vocabulaire").value = equipe.reglages.vocabulaire;
  $("etat-secours").textContent = equipe.reglages.secoursHash
    ? "Un code de secours existe. En créer un nouveau rend l'ancien inutilisable."
    : "Aucun code de secours : si le directeur oublie son code PIN, rien ne permet de le récupérer.";
  rendreStats();
  rendreSecurite();
}

const minutes = (n) => (n == null ? "—" : `${n} min`);
function rendreStats() {
  const s = statistiques(etat);
  const liste = (items, texte) => (items.length ? `<ol>${items.map((x) => `<li>${esc(texte(x))}</li>`).join("")}</ol>` : `<small>Rien pour le moment</small>`);
  $("stats").innerHTML = `
    <div class="stat"><span>Chiffre d'affaires</span><strong class="num">${montant(s.ca)} €</strong><small>${pluriel(s.tables, "table")} encaissée${s.tables > 1 ? "s" : ""}</small></div>
    <div class="stat"><span>Ticket moyen</span><strong class="num">${s.ticketMoyen == null ? "—" : montant(s.ticketMoyen) + " €"}</strong><small>${s.parCouvert == null ? "" : `${montant(s.parCouvert)} € par couvert · ${pluriel(s.couverts, "couvert")}`}</small></div>
    <div class="stat"><span>Par moyen de paiement</span><small class="num">Carte ${montant(s.parMode.carte)} € · Espèces ${montant(s.parMode.especes)} € · Autre ${montant(s.parMode.autre)} €</small></div>
    <div class="stat"><span>Préparation moyenne au bar</span><strong class="num">${minutes(s.attenteBar)}</strong><small class="num">${minutes(s.attenteCuisine)} en cuisine</small></div>
    <div class="stat large"><span>Les plus demandés</span>${liste(s.plusVendus, (x) => `${x.nom} (${x.quantite})`)}</div>
    <div class="stat large"><span>Ruptures du service</span>${liste(s.ruptures, (x) => `${x.nom} (${x.fois})`)}</div>`;
}

const LIBELLES_SECURITE = {
  installation: "Installation", connexion: "Connexion", echec_pin: "Code PIN incorrect", blocage: "Compte bloqué",
  verrouillage_auto: "Verrouillage automatique", secours_utilise: "Code de secours utilisé", echec_secours: "Code de secours incorrect",
  secours_cree: "Nouveau code de secours", pin_change: "Code PIN changé", equipe: "Équipe modifiée", reglages: "Réglages modifiés",
};
function rendreSecurite() {
  const lignes = securite.slice(0, 60);
  $("resume-securite").textContent = securite.length ? pluriel(securite.length, "événement") : "";
  $("journal-securite").innerHTML = lignes.length
    ? `<tr><th>Heure</th><th>Événement</th><th class="masquable">Détail</th><th>Par</th></tr>` + lignes.map((j) => `
      <tr class="${/echec|blocage/.test(j.type) ? "echec" : ""}">
        <td class="num doux">${new Date(j.heure).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
        <td>${esc(LIBELLES_SECURITE[j.type] || j.type)}</td>
        <td class="masquable doux">${esc(j.detail)}</td>
        <td class="doux">${esc(j.par || "—")}</td>
      </tr>`).join("")
    : `<tr><td class="vide">Aucun événement.</td></tr>`;
}

// Le résultat d'une modification de l'équipe : enregistrer (et noter dans le journal de sécurité), ou afficher l'erreur
function appliquerEquipe(resultat, zoneErreur, description = "", type = "equipe") {
  if (resultat.erreur) { zoneErreur.textContent = resultat.erreur; return false; }
  if (description) noter(type, description);
  equipe = resultat.equipe;
  moi = equipe.comptes.find((c) => c.id === moi.id) || null;
  sauverEquipe();
  appliquerVues();
  rendre();
  return true;
}

// Deux appuis pour supprimer
function confirmerSuppression(bouton) {
  if (bouton.dataset.confirme) return true;
  bouton.dataset.confirme = "1";
  bouton.textContent = "Confirmer la suppression";
  return false;
}

function ouvrirCompte(id) {
  const c = id ? equipe.comptes.find((x) => x.id === id) : null;
  $("dlg-compte-titre").textContent = c ? `Modifier ${c.nom}` : "Nouveau compte";
  $("compte-nom").value = c?.nom || "";
  $("compte-role").innerHTML = equipe.roles.map((r) => `<option value="${esc(r.id)}" ${r.id === (c?.roleId || "serveur") ? "selected" : ""}>${esc(r.nom)}</option>`).join("");
  $("compte-pin").value = "";
  $("compte-pin").required = !c;
  $("compte-pin").placeholder = c ? "Laisser vide pour ne pas changer" : "4 à 6 chiffres";
  $("compte-erreur").textContent = "";
  const supprimer = $("compte-supprimer");
  supprimer.hidden = !c || c.id === moi.id;
  delete supprimer.dataset.confirme;
  supprimer.textContent = "Supprimer";
  $("form-compte").dataset.id = c?.id || "";
  $("dlg-compte").showModal();
}

function casesHTML(liste, coches, nom, desactive) {
  return liste.map((x) => `<label class="case ${desactive ? "desactivee" : ""}">
    <input type="checkbox" name="${nom}" value="${esc(x.id)}" ${coches.includes(x.id) ? "checked" : ""} ${desactive ? "disabled" : ""}>
    <span><b>${esc(x.nom)}</b>${x.detail ? `<small>${esc(x.detail)}</small>` : ""}</span>
  </label>`).join("");
}

function ouvrirRole(id) {
  const r = id ? equipe.roles.find((x) => x.id === id) : null;
  const directeur = r?.id === DIRECTEUR;
  $("dlg-role-titre").textContent = r ? `Modifier « ${r.nom} »` : "Nouveau type de poste";
  $("role-nom").value = r?.nom || "";
  $("role-droits").innerHTML = (directeur ? `<p class="note">Le directeur a toujours tous les droits.</p>` : "") +
    casesHTML(DROITS, directeur ? DROITS.map((d) => d.id) : r?.droits || [], "droit", directeur);
  $("role-ecoute").innerHTML = casesHTML(ECOUTES, r?.ecoute || [], "ecoute", false);
  $("role-erreur").textContent = "";
  const supprimer = $("role-supprimer");
  supprimer.hidden = !r || directeur;
  delete supprimer.dataset.confirme;
  supprimer.textContent = "Supprimer";
  $("form-role").dataset.id = r?.id || "";
  $("dlg-role").showModal();
}

$("btn-nouveau-compte").addEventListener("click", () => ouvrirCompte(null));
$("btn-nouveau-role").addEventListener("click", () => ouvrirRole(null));
$("liste-comptes").addEventListener("click", (e) => { const b = e.target.closest("[data-modifier-compte]"); if (b) ouvrirCompte(b.dataset.modifierCompte); });
$("liste-roles").addEventListener("click", (e) => { const b = e.target.closest("[data-modifier-role]"); if (b) ouvrirRole(b.dataset.modifierRole); });

$("form-compte").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pin = $("compte-pin").value.trim();
  const roleId = $("compte-role").value;
  if (pin) {
    const probleme = pinValide(pin, longueurPin(roleId));
    if (probleme) { $("compte-erreur").textContent = probleme; return; }
  }
  const id = $("form-compte").dataset.id || null;
  const nom = $("compte-nom").value.trim();
  const poste = equipe.roles.find((r) => r.id === roleId)?.nom || "";
  const resultat = enregistrerCompte(equipe, moi, { id, nom, roleId, pinHash: pin ? await hacherPin(pin) : null });
  const description = `${id ? "Compte modifié" : "Compte créé"} : ${nom} (${poste})${id && pin ? ", nouveau code PIN" : ""}`;
  if (appliquerEquipe(resultat, $("compte-erreur"), description)) $("dlg-compte").close();
});

$("compte-supprimer").addEventListener("click", (e) => {
  if (!confirmerSuppression(e.currentTarget)) return;
  const compte = equipe.comptes.find((c) => c.id === $("form-compte").dataset.id);
  if (appliquerEquipe(supprimerCompte(equipe, moi, compte?.id), $("compte-erreur"), `Compte supprimé : ${compte?.nom || ""}`)) $("dlg-compte").close();
});

$("form-role").addEventListener("submit", (e) => {
  e.preventDefault();
  const coches = (nom) => [...$("form-role").querySelectorAll(`input[name="${nom}"]:checked`)].map((x) => x.value);
  const id = $("form-role").dataset.id || null;
  const resultat = enregistrerRole(equipe, moi, { id, nom: $("role-nom").value, droits: coches("droit"), ecoute: coches("ecoute") });
  const droits = coches("droit").map(nomDroit).join(", ") || "aucun droit";
  if (appliquerEquipe(resultat, $("role-erreur"), `${id ? "Poste modifié" : "Poste créé"} : ${$("role-nom").value.trim()} (${droits})`)) $("dlg-role").close();
});

$("role-supprimer").addEventListener("click", (e) => {
  if (!confirmerSuppression(e.currentTarget)) return;
  const poste = equipe.roles.find((r) => r.id === $("form-role").dataset.id);
  if (appliquerEquipe(supprimerRole(equipe, moi, poste?.id), $("role-erreur"), `Poste supprimé : ${poste?.nom || ""}`)) $("dlg-role").close();
});

function enregistrer(reglages, description) {
  $("reglages-erreur").textContent = "";
  return appliquerEquipe(enregistrerReglages(equipe, moi, reglages), $("reglages-erreur"), description, "reglages");
}

$("form-reglages").addEventListener("submit", (e) => {
  e.preventDefault();
  if (enregistrer({ codeServeur: $("reglage-code").value }, "Code d'accès du serveur changé")) $("reglage-code").value = "";
});

$("form-verrouillage").addEventListener("submit", (e) => {
  e.preventDefault();
  const m = Number($("reglage-verrouillage").value);
  enregistrer({ verrouillageMinutes: m }, `Verrouillage automatique : ${m ? `${m} minutes` : "jamais"}`);
});

$("form-vocabulaire").addEventListener("submit", (e) => {
  e.preventDefault();
  if (enregistrer({ vocabulaire: $("reglage-vocabulaire").value }, "Vocabulaire du restaurant modifié")) $("reglage-vocabulaire").blur();
});

// Nouveau code de secours : deux appuis, car l'ancien code devient inutilisable
$("btn-secours").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.confirme) {
    b.dataset.confirme = "1";
    b.textContent = "Confirmer : remplacer le code de secours";
    setTimeout(() => { delete b.dataset.confirme; b.textContent = "Créer un nouveau code de secours"; }, 4000);
    return;
  }
  delete b.dataset.confirme;
  b.textContent = "Créer un nouveau code de secours";
  const code = nouveauCodeSecours();
  if (enregistrer({ secoursHash: await hacherPin(codeSecoursNormalise(code)) }, "Nouveau code de secours créé")) {
    afficherCodeSecours(code, () => { $("depart").hidden = true; });
  }
});

// ---------- Navigation ----------
function appliquerVues() {
  const vues = vuesAutorisees(role());
  document.querySelectorAll("#onglets button").forEach((b) => { b.hidden = !vues.includes(b.dataset.vue); });
  allerA(vues.includes(vueActive) ? vueActive : vues[0] || "aucune");
}

function allerA(vue) {
  const vues = vuesAutorisees(role());
  if (vue !== "aucune" && !vues.includes(vue)) return;
  vueActive = vue;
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
  const moins = e.target.closest("[data-moins]");
  if (moins) {
    if (!autorise("annuler")) { refuser("annuler"); return; }
    appliquerEtAnnoncer([{ type: "annuler", table: tableCourante, produit_id: moins.dataset.moins, unite: true }]);
    return;
  }
  const plus = e.target.closest("[data-plus]");
  if (plus) { ajouterProduit(produit(plus.dataset.plus)); return; }
  const b = e.target.closest("[data-produit]");
  if (b) ajouterProduit(produit(b.dataset.produit));
});
// Les produits sont des div : Entrée et Espace doivent marcher comme sur un bouton
$("tuiles").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-produit]")) { e.preventDefault(); e.target.click(); }
});

$("bascule-vue").addEventListener("click", (e) => {
  const b = e.target.closest("[data-affichage]");
  if (!b) return;
  affichage = b.dataset.affichage === "liste" ? "liste" : "tuiles";
  ecrire("affichage", affichage);
  rendreCaisse();
});

$("btn-ouvrir-table").addEventListener("click", ouvrirChoixTable);

// Bouton clavier du micro : affiche ou masque la saisie au clavier
$("btn-clavier").addEventListener("click", () => {
  const ouvert = $("pt-voix").classList.toggle("saisie-ouverte");
  $("btn-clavier").setAttribute("aria-expanded", String(ouvert));
  if (ouvert) $("saisie").focus();
});

function ajouterProduit(p, format) {
  if (!p) return;
  if (!autorise("commander")) { refuser("commander"); return; }
  if (!table()) { produitEnSuspens = p; ouvrirChoixTable(); return; }
  if (!format && p.formats.length > 1 && !etat.epuises.includes(p.id)) { ouvrirChoixFormat(p); return; }
  appliquerEtAnnoncer([{ type: "commande", table: tableCourante, lignes: [{ produit_id: p.id, quantite: 1, format }] }]);
}

function ouvrirChoixFormat(p) {
  if (!p) return;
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
  $("bloc-ouvrir").hidden = !autorise("commander");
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
  appliquerEtAnnoncer([{ type: "ouvrir_table", table: numero, couverts: couverts > 0 ? couverts : undefined }]);
  if (tableExiste(etat, numero)) tableChoisie(numero);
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
  if (e.target.closest("[data-addition]")) ouvrirAddition();
  if (e.target.closest("[data-confirmer]")) appliquerEtAnnoncer([{ type: "envoyer", table: t, confirmer: true }]);
  if (e.target.closest("[data-fermer-table]")) {
    if (!autorise("fermer_table")) { refuser("fermer_table"); return; }
    // Pas de fenêtre « confirm » (bloquante sur iPhone) : on demande un second appui
    if (fermetureDemandee !== t) {
      fermetureDemandee = t;
      rendreTicket();
      setTimeout(() => { if (fermetureDemandee === t) { fermetureDemandee = null; rendreTicket(); } }, 4000);
      return;
    }
    fermetureDemandee = null;
    etat = fermerTable(etat, t, undefined, moi.nom);
    tableCourante = null;
    sauver();
    rendre();
  }
});

// ---------- Addition et encaissement ----------
function ouvrirAddition() {
  if (!autorise("encaisser")) { refuser("encaisser"); return; }
  const t = table();
  if (!t) return;
  const toutes = [...t.envoyees, ...t.enAttente];
  $("dlg-addition-titre").textContent = `Addition, table ${t.numero}`;
  $("addition-lignes").innerHTML = grouper(toutes).map(({ ligne: l, quantite }) => {
    const prix = produit(l.produitId)?.prix;
    return `<li><span class="q">${quantite}</span><span>${esc(l.nom)}${l.format ? ` <span class="doux">${esc(l.format)}</span>` : ""}</span><span>${prix == null ? "—" : montant(prix * quantite)}</span></li>`;
  }).join("");
  const articles = toutes.reduce((s, l) => s + l.quantite, 0);
  $("addition-detail").textContent = [pluriel(articles, "article"), t.couverts ? pluriel(t.couverts, "couvert") : ""].filter(Boolean).join(" · ");
  $("addition-total").textContent = montant(totalTable(etat, t.numero)) + " €";
  const bloque = t.enAttente.length > 0;
  $("addition-erreur").textContent = bloque ? "Des articles ne sont pas encore envoyés : envoyez-les ou annulez-les avant d'encaisser." : "";
  $("paiement").querySelectorAll("button").forEach((b) => { b.disabled = bloque; });
  $("dlg-addition").showModal();
}

$("paiement").addEventListener("click", (e) => {
  const b = e.target.closest("[data-payer]");
  if (!b || b.disabled) return;
  if (!autorise("encaisser")) { refuser("encaisser"); return; }
  const r = encaisser(etat, tableCourante, b.dataset.payer, undefined, moi.nom);
  etat = r.etat;
  if (!tableExiste(etat, tableCourante)) { tableCourante = null; $("dlg-addition").close(); }
  annoncer(r.messages, { manuel: true });
  rendre();
});

// ---------- Export du service (journal et encaissements, pour un tableur) ----------
function exporter() {
  if (!autorise("carte") && role()?.id !== DIRECTEUR) { refuser("carte"); return; }
  const url = URL.createObjectURL(new Blob([exportCSV(etat)], { type: "text/csv;charset=utf-8" }));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `service-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("btn-exporter").addEventListener("click", exporter);
$("btn-exporter-equipe").addEventListener("click", exporter);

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
    if (!autorise("bons_" + destination)) { refuser("bons_" + destination); return; }
    const resultat = marquerPret(etat, b.dataset.pret, undefined, moi.nom);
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
  if (!autorise("carte")) { refuser("carte"); return; }
  const { produits, erreurs } = parserCSV(texte);
  $("erreurs-csv").textContent = erreurs.slice(0, 10).join(" · ");
  if (!produits.length) return;
  etat = { ...etat, produits, epuises: etat.epuises.filter((id) => produits.some((p) => p.id === id)) };
  annoncer([{ priorite: 3, texte: `Carte chargée : ${produits.length} produits.`, categorie: "systeme" }]);
  rendre();
}

$("fichier-csv").addEventListener("change", async (e) => {
  const fichier = e.target.files[0];
  e.target.value = "";
  if (!fichier) return;
  if (fichier.size > TAILLE_MAX_CSV) { $("erreurs-csv").textContent = "Fichier trop gros (1 Mo au maximum)."; return; }
  chargerCarte(await fichier.text());
});

$("btn-exemple").addEventListener("click", async () => {
  const rep = await fetch("carte-exemple.csv");
  chargerCarte(await rep.text());
});

$("btn-reinit").addEventListener("click", (e) => {
  if (!autorise("carte")) { refuser("carte"); return; }
  const b = e.currentTarget;
  if (!b.dataset.confirme) { b.dataset.confirme = "1"; b.textContent = "Confirmer : tout effacer (exportez avant)"; return; }
  etat = etatInitial(etat.produits);
  fil = [];
  tableCourante = null;
  delete b.dataset.confirme;
  b.textContent = "Nouveau service";
  sauver();
  rendre();
});

// ---------- Connexion ----------
let compteChoisi = null;
let pinSaisi = "";

const ECRANS = ["ecran-installation", "ecran-connexion", "ecran-pin", "ecran-secours-affiche", "ecran-secours", "ecran-nouveau-pin"];
function afficherEcran(nom) {
  for (const id of ECRANS) $(id).hidden = id !== nom;
  $("depart").hidden = false;
}

function ecranAccueil() {
  if (!window.crypto?.subtle) {
    afficherEcran("ecran-connexion");
    $("personnes").innerHTML = `<p class="erreurs">Ouvrez l'application en https (adresse sécurisée) : les codes PIN ne peuvent pas être vérifiés autrement.</p>`;
    return;
  }
  if (!equipe.comptes.length) { afficherEcran("ecran-installation"); return; }
  afficherEcran("ecran-connexion");
  const comptes = [...equipe.comptes].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  $("personnes").innerHTML = comptes.map((c) =>
    `<button class="personne" data-compte="${esc(c.id)}"><b>${esc(c.nom)}</b><span>${esc(roleDe(equipe, c)?.nom || "")}</span></button>`
  ).join("");
}

// Code de secours : tiré au hasard par le navigateur, haché comme un code PIN, affiché une seule fois
const nouveauCodeSecours = () => genererCodeSecours((n) => crypto.getRandomValues(new Uint8Array(n)));
let apresSecours = null;
function afficherCodeSecours(code, ensuite) {
  $("code-secours").textContent = code;
  apresSecours = ensuite;
  afficherEcran("ecran-secours-affiche");
}
$("secours-note").addEventListener("click", () => {
  $("code-secours").textContent = "";
  const suite = apresSecours;
  apresSecours = null;
  suite?.();
});

$("form-installation").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pin = $("inst-pin").value.trim();
  const erreur = $("erreur-installation");
  const probleme = pinValide(pin, longueurPin(DIRECTEUR));
  if (probleme) { erreur.textContent = probleme; return; }
  if (pin !== $("inst-pin2").value.trim()) { erreur.textContent = "Les deux codes PIN ne sont pas identiques."; return; }
  const code = nouveauCodeSecours();
  const resultat = installer(equipe, {
    nom: $("inst-nom").value, pinHash: await hacherPin(pin), codeServeur: $("inst-code").value,
    secoursHash: await hacherPin(codeSecoursNormalise(code)),
  });
  if (resultat.erreur) { erreur.textContent = resultat.erreur; return; }
  equipe = resultat.equipe;
  sauverEquipe();
  $("form-installation").reset();
  noter("installation", "compte directeur créé", equipe.comptes[0].nom);
  afficherCodeSecours(code, () => ouvrirSession(equipe.comptes[0]));
});

$("personnes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-compte]");
  if (!b) return;
  compteChoisi = equipe.comptes.find((c) => c.id === b.dataset.compte);
  if (!compteChoisi) return;
  pinSaisi = "";
  $("pin-nom").textContent = compteChoisi.nom;
  $("pin-role").textContent = roleDe(equipe, compteChoisi)?.nom || "";
  $("erreur-pin").textContent = "";
  $("pin-oublie").hidden = compteChoisi.roleId !== DIRECTEUR;
  rendrePin();
  afficherEcran("ecran-pin");
});

function rendrePin() {
  $("points-pin").innerHTML = Array.from({ length: 6 }, (_, i) => `<span class="${i < pinSaisi.length ? "plein" : ""}"></span>`).join("");
}

async function validerPin() {
  const attente = attenteRestante(compteChoisi.id);
  if (attente) { $("erreur-pin").textContent = `Trop d'essais. Réessayez dans ${Math.ceil(attente / 1000)} s.`; return; }
  if (pinSaisi.length < 4) return;
  const longueur = pinSaisi.length;
  const ok = await verifierPin(pinSaisi, compteChoisi.pinHash);
  pinSaisi = "";
  rendrePin();
  if (!ok) {
    noterEchec(compteChoisi.id);
    const bloque = attenteRestante(compteChoisi.id);
    noter(bloque ? "blocage" : "echec_pin", bloque ? `bloqué ${Math.ceil(bloque / 1000)} s après ${verrous[compteChoisi.id].echecs} échecs` : `essai ${verrous[compteChoisi.id].echecs}`, compteChoisi.nom);
    $("erreur-pin").textContent = bloque ? `Code incorrect. Compte bloqué ${Math.ceil(bloque / 1000)} s.` : "Code incorrect.";
    return;
  }
  effacerEchecs(compteChoisi.id);
  // Un directeur doit avoir un code de 6 chiffres : on lui en fait choisir un avant d'ouvrir la session
  if (longueur < longueurPin(compteChoisi.roleId)) {
    $("form-nouveau-pin").reset();
    $("erreur-nouveau-pin").textContent = "";
    afficherEcran("ecran-nouveau-pin");
    return;
  }
  noter("connexion", roleDe(equipe, compteChoisi)?.nom || "", compteChoisi.nom);
  ouvrirSession(compteChoisi);
}

function touchePin(touche) {
  $("erreur-pin").textContent = "";
  if (touche === "effacer") pinSaisi = pinSaisi.slice(0, -1);
  else if (touche === "valider") { validerPin(); return; }
  else if (/^\d$/.test(touche) && pinSaisi.length < 6) pinSaisi += touche;
  rendrePin();
}

$("pave").addEventListener("click", (e) => { const b = e.target.closest("[data-touche]"); if (b) touchePin(b.dataset.touche); });
document.addEventListener("keydown", (e) => {
  if ($("ecran-pin").hidden || $("depart").hidden) return;
  if (/^\d$/.test(e.key)) touchePin(e.key);
  else if (e.key === "Backspace") touchePin("effacer");
  else if (e.key === "Enter") touchePin("valider");
});
$("pin-retour").addEventListener("click", () => { compteChoisi = null; pinSaisi = ""; ecranAccueil(); });

// Nouveau code PIN obligatoire (après un code correct, donc la personne est bien identifiée)
$("form-nouveau-pin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pin = $("nouveau-pin").value.trim();
  const probleme = pinValide(pin, longueurPin(compteChoisi.roleId));
  if (probleme) { $("erreur-nouveau-pin").textContent = probleme; return; }
  if (pin !== $("nouveau-pin2").value.trim()) { $("erreur-nouveau-pin").textContent = "Les deux codes PIN ne sont pas identiques."; return; }
  const r = changerMonPin(equipe, compteChoisi, await hacherPin(pin));
  if (r.erreur) { $("erreur-nouveau-pin").textContent = r.erreur; return; }
  equipe = r.equipe;
  sauverEquipe();
  $("form-nouveau-pin").reset();
  const compte = equipe.comptes.find((c) => c.id === compteChoisi.id);
  noter("pin_change", "passage à 6 chiffres", compte.nom);
  noter("connexion", roleDe(equipe, compte)?.nom || "", compte.nom);
  ouvrirSession(compte);
});

// Code PIN oublié (directeur) : code de secours, soumis au même blocage que le code PIN
const CLE_SECOURS = "secours";
$("pin-oublie").addEventListener("click", () => {
  $("form-secours").reset();
  $("erreur-secours").textContent = "";
  $("secours-sous").textContent = equipe.reglages.secoursHash
    ? `${compteChoisi.nom} : tapez le code de secours noté à l'installation, puis un nouveau code PIN.`
    : "Aucun code de secours n'existe sur cet appareil. Un autre directeur peut vous donner un nouveau code PIN dans l'onglet Équipe.";
  $("form-secours").hidden = !equipe.reglages.secoursHash;
  afficherEcran("ecran-secours");
});
$("secours-retour").addEventListener("click", () => afficherEcran("ecran-pin"));

$("form-secours").addEventListener("submit", async (e) => {
  e.preventDefault();
  const erreur = $("erreur-secours");
  const attente = attenteRestante(CLE_SECOURS);
  if (attente) { erreur.textContent = `Trop d'essais. Réessayez dans ${Math.ceil(attente / 1000)} s.`; return; }
  const pin = $("secours-pin").value.trim();
  const probleme = pinValide(pin, longueurPin(DIRECTEUR));
  if (probleme) { erreur.textContent = probleme; return; }
  if (pin !== $("secours-pin2").value.trim()) { erreur.textContent = "Les deux codes PIN ne sont pas identiques."; return; }
  const ok = await verifierPin(codeSecoursNormalise($("secours-code").value), equipe.reglages.secoursHash);
  if (!ok) {
    noterEchec(CLE_SECOURS);
    noter("echec_secours", `pour ${compteChoisi.nom}`, compteChoisi.nom);
    const bloque = attenteRestante(CLE_SECOURS);
    erreur.textContent = bloque ? `Code de secours incorrect. Bloqué ${Math.ceil(bloque / 1000)} s.` : "Code de secours incorrect.";
    return;
  }
  effacerEchecs(CLE_SECOURS);
  effacerEchecs(compteChoisi.id);
  // Le code de secours ne sert qu'une fois : un nouveau est créé et affiché
  const nouveau = nouveauCodeSecours();
  const r = reinitialiserPin(equipe, compteChoisi.id, await hacherPin(pin), await hacherPin(codeSecoursNormalise(nouveau)));
  if (r.erreur) { erreur.textContent = r.erreur; return; }
  equipe = r.equipe;
  sauverEquipe();
  $("form-secours").reset();
  const compte = equipe.comptes.find((c) => c.id === compteChoisi.id);
  noter("secours_utilise", "nouveau code PIN choisi, nouveau code de secours créé", compte.nom);
  afficherCodeSecours(nouveau, () => { noter("connexion", roleDe(equipe, compte)?.nom || "", compte.nom); ouvrirSession(compte); });
});

async function ouvrirSession(compte) {
  moi = compte;
  compteChoisi = null;
  derniereActivite = Date.now();
  $("depart").hidden = true;
  $("nom-utilisateur").textContent = moi.nom;
  $("initiales").textContent = moi.nom.split(/\s+/).map((m) => m[0] || "").join("").slice(0, 2).toUpperCase();
  $("role-utilisateur").textContent = role()?.nom || "";
  appliquerVues();
  rendre();
  try {
    // L'iPhone exige un appui pour autoriser le micro et le son : la connexion en est un
    flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    flux = null;
    statut("Micro indisponible : utilisez le clavier.");
  }
  parler(`Bonjour ${moi.nom}.`);
}

function verrouiller() {
  moi = null;
  flux?.getTracks().forEach((t) => t.stop());
  flux = null;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  ecranAccueil();
}

$("utilisateur").addEventListener("click", verrouiller);

// ---------- Verrouillage automatique (réglé par le directeur) ----------
let derniereActivite = Date.now();
for (const evenement of ["pointerdown", "keydown"]) document.addEventListener(evenement, () => { derniereActivite = Date.now(); }, { capture: true, passive: true });
setInterval(() => {
  const delai = equipe.reglages.verrouillageMinutes;
  if (!moi || !delai || enregistreur?.state === "recording") return;
  if (Date.now() - derniereActivite > delai * 60000) {
    noter("verrouillage_auto", `après ${delai} minutes sans utilisation`);
    verrouiller();
  }
}, 15000);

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
ecranAccueil();
