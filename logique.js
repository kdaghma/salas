// Logique du service : carte, tables, ruptures, allergies, tickets.
// Ce fichier ne dépend ni du navigateur ni de l'IA : il est testable seul (voir tests/).

export function normaliser(texte) {
  return String(texte ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ---------- Import de la carte (CSV) ----------
// Colonnes reconnues : id ; nom ; categorie ; prix ; destination (bar/cuisine) ; allergenes ; formats
// Plusieurs allergènes ou formats sont séparés par « | » (ex. : gluten|lait, bouteille|verre).
export function parserCSV(texte) {
  const lignes = String(texte).replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lignes.length) return { produits: [], erreurs: ["Fichier vide"] };

  const sep = lignes[0].split(";").length >= lignes[0].split(",").length ? ";" : ",";
  const decouper = (ligne) => {
    const cases = [];
    let courant = "";
    let entreGuillemets = false;
    for (let i = 0; i < ligne.length; i++) {
      const c = ligne[i];
      if (c === '"') {
        if (entreGuillemets && ligne[i + 1] === '"') { courant += '"'; i++; }
        else entreGuillemets = !entreGuillemets;
      } else if (c === sep && !entreGuillemets) { cases.push(courant); courant = ""; }
      else courant += c;
    }
    cases.push(courant);
    return cases.map((x) => x.trim());
  };

  const entetes = decouper(lignes[0]).map(normaliser);
  const colonne = (nom) => entetes.indexOf(nom);
  const ci = {
    id: colonne("id"), nom: colonne("nom"), categorie: colonne("categorie"), prix: colonne("prix"),
    destination: colonne("destination"), allergenes: colonne("allergenes"), formats: colonne("formats"),
  };
  if (ci.nom < 0) return { produits: [], erreurs: ['Colonne « nom » manquante dans la première ligne'] };

  const produits = [];
  const erreurs = [];
  const ids = new Set();
  const liste = (s) => s.split("|").map((x) => x.trim()).filter(Boolean);

  lignes.slice(1).forEach((ligne, i) => {
    const v = decouper(ligne);
    const lire = (cle) => (ci[cle] >= 0 ? v[ci[cle]] || "" : "");
    const nom = lire("nom");
    if (!nom) { erreurs.push(`Ligne ${i + 2} : nom vide`); return; }
    const id = lire("id") || "P-" + String(i + 1).padStart(3, "0");
    if (ids.has(id)) { erreurs.push(`Ligne ${i + 2} : identifiant en double (${id})`); return; }
    ids.add(id);
    const prix = parseFloat(lire("prix").replace(",", "."));
    produits.push({
      id,
      nom,
      categorie: lire("categorie") || "Divers",
      prix: Number.isNaN(prix) ? null : prix,
      destination: normaliser(lire("destination")) === "bar" ? "bar" : "cuisine",
      allergenes: liste(lire("allergenes")).map((a) => normaliser(a)),
      formats: liste(lire("formats")),
    });
  });
  return { produits, erreurs };
}

// ---------- État du service ----------
// Numéro de table : lettres, chiffres, espace ou tiret, 12 caractères au plus.
// Refuse « __proto__ » & co (pollution de prototype) et toute valeur exotique.
const FORMAT_TABLE = /^[\p{L}\p{N}][\p{L}\p{N} -]{0,11}$/u;
export const numeroTableValide = (numero) => typeof numero === "string" && FORMAT_TABLE.test(numero);
// Lecture sûre : seulement les tables réellement ouvertes (jamais les propriétés héritées)
export const tableExiste = (etat, numero) => numeroTableValide(numero) && Object.hasOwn(etat.tables, numero);

export function etatInitial(produits = []) {
  return { produits, epuises: [], tables: {}, tickets: [], journal: [], encaissements: [], compteur: 0 };
}

// Complète un état enregistré par une ancienne version de l'appli
export function migrerEtat(etat) {
  return { ...etatInitial(), ...etat, encaissements: Array.isArray(etat?.encaissements) ? etat.encaissements : [] };
}

// Version courte de la carte, envoyée à l'IA (pas de prix ni d'allergènes : inutile pour comprendre)
export function carteCompacte(etat) {
  return etat.produits.map((p) => ({ id: p.id, nom: p.nom, categorie: p.categorie, formats: p.formats }));
}

export function trouverProduit(etat, { produit_id, nom } = {}) {
  if (produit_id) {
    const p = etat.produits.find((x) => x.id === produit_id);
    if (p) return p;
  }
  const n = normaliser(nom);
  if (!n) return null;
  return (
    etat.produits.find((x) => normaliser(x.nom) === n) ||
    etat.produits.find((x) => normaliser(x.nom).includes(n) || n.includes(normaliser(x.nom))) ||
    null
  );
}

// Alternative à un produit épuisé : même catégorie, disponible, prix le plus proche
export function alternative(etat, produit) {
  const ecart = (p) => (p.prix == null || produit.prix == null ? Infinity : Math.abs(p.prix - produit.prix));
  return (
    etat.produits
      .filter((p) => p.id !== produit.id && p.categorie === produit.categorie && !etat.epuises.includes(p.id))
      .sort((a, b) => ecart(a) - ecart(b))[0] || null
  );
}

export function decrireLigne(l) {
  let texte = `${l.quantite} ${l.nom}`;
  if (l.format) texte += ` (${l.format})`;
  if (l.modificateurs?.length) texte += `, ${l.modificateurs.join(", ")}`;
  return texte;
}

// Priorités : 1 = critique (allergie), 2 = urgent (rupture, plat prêt, question), 3 = normal,
// 4 = information (affichée à l'écran, jamais dite dans l'oreillette)
// Catégories : qui doit l'entendre dans l'oreillette (voir ECOUTES dans comptes.js)
// auteur : nom de la personne connectée, noté dans le journal
export function appliquerActions(etatSource, actions, maintenant = new Date().toISOString(), auteur = null) {
  const etat = structuredClone(etatSource);
  const messages = [];
  const dire = (priorite, texte, categorie) => messages.push({ priorite, texte, categorie });
  const noter = (type, detail) => etat.journal.push({ heure: maintenant, type, detail, ...(auteur ? { par: auteur } : {}) });

  const table = (numero, creer = true) => {
    const num = String(numero ?? "").trim();
    if (!numeroTableValide(num)) return null;
    if (!Object.hasOwn(etat.tables, num) && creer) {
      etat.tables[num] = { numero: num, couverts: null, ouverteA: maintenant, serveur: auteur, allergies: [], enAttente: [], envoyees: [] };
    }
    return Object.hasOwn(etat.tables, num) ? etat.tables[num] : null;
  };

  // « Non, pas un mojito, un spritz » : remplacer = annuler l'ancien produit puis commander le nouveau
  const liste = (actions || []).flatMap((a) => (a?.type === "remplacer"
    ? [{ type: "annuler", table: a.table, produit_id: a.produit_id, nom: a.nom, silencieux: true }, { type: "commande", table: a.table, lignes: a.lignes }]
    : [a]));

  for (const a of liste) {
    switch (a?.type) {
      case "ouvrir_table": {
        const t = table(a.table);
        if (!t) { dire(2, "Numéro de table manquant.", "commande"); break; }
        const couverts = parseInt(a.couverts, 10);
        if (couverts > 0) t.couverts = Math.min(couverts, 99);
        dire(3, `Table ${t.numero} ouverte${t.couverts ? `, ${t.couverts} couverts` : ""}.`, "commande");
        noter("ouverture", `table ${t.numero}`);
        break;
      }

      case "allergie": {
        const t = table(a.table);
        if (!t) { dire(2, "Pour quelle table, l'allergie ?", "allergie"); break; }
        const allergenes = (a.allergenes || []).map(normaliser).filter(Boolean);
        t.allergies = [...new Set([...t.allergies, ...allergenes])];
        dire(3, `Table ${t.numero} : ${allergenes.join(", ")} noté.`, "allergie");
        noter("allergie", `table ${t.numero} : ${allergenes.join(", ")}`);
        // Vérifie aussi les plats déjà commandés
        for (const l of [...t.enAttente, ...t.envoyees]) {
          const p = etat.produits.find((x) => x.id === l.produitId);
          const conflit = (p?.allergenes || []).filter((x) => allergenes.includes(x));
          if (conflit.length) { l.alerte = conflit; dire(1, `Attention, ${conflit.join(", ")} : ${l.nom} déjà commandé, table ${t.numero}.`, "allergie"); }
        }
        break;
      }

      case "commande": {
        const t = table(a.table);
        if (!t) { dire(2, "Pour quelle table ?", "commande"); break; }
        const ajoutees = [];
        for (const l of a.lignes || []) {
          const p = trouverProduit(etat, l);
          if (!p) { dire(2, `${l.nom || "Ce produit"} : introuvable sur la carte.`, "commande"); continue; }

          if (etat.epuises.includes(p.id)) {
            const alt = alternative(etat, p);
            dire(2, alt ? `${p.nom} épuisé. Propose ${alt.nom}.` : `${p.nom} épuisé.`, "rupture");
            noter("rupture_evitee", `${p.nom}, table ${t.numero}`);
            continue;
          }

          let format = null;
          if (l.format) format = p.formats.find((f) => normaliser(f) === normaliser(l.format)) || l.format;
          else if (p.formats.length === 1) format = p.formats[0];

          const ligne = {
            id: "L" + ++etat.compteur,
            produitId: p.id,
            nom: p.nom,
            quantite: Math.min(99, Math.max(1, parseInt(l.quantite, 10) || 1)),
            format,
            modificateurs: (l.modificateurs || []).map((m) => String(m).slice(0, 60)).slice(0, 10),
            destination: p.destination,
            aPreciser: p.formats.length > 1 && !format,
          };

          // Une précision (« bouteille ») remplace la ligne qui attendait cette précision
          const aRemplacer = t.enAttente.findIndex((x) => x.produitId === p.id && x.aPreciser);
          if (aRemplacer >= 0 && !ligne.aPreciser) t.enAttente.splice(aRemplacer, 1, ligne);
          else t.enAttente.push(ligne);

          if (ligne.aPreciser) dire(2, `${p.nom} : ${p.formats.join(" ou ")} ?`, "commande");
          const conflit = p.allergenes.filter((x) => t.allergies.includes(x));
          if (conflit.length) { ligne.alerte = conflit; dire(1, `Attention, ${conflit.join(", ")} : ${p.nom}, table ${t.numero}.`, "allergie"); }
          ajoutees.push(ligne);
        }
        if (ajoutees.length) dire(3, `Table ${t.numero} : ${ajoutees.map(decrireLigne).join(", ")}.`, "commande");
        break;
      }

      case "envoyer": {
        const t = table(a.table, false);
        if (!t || !t.enAttente.length) { dire(2, `Rien à envoyer${t ? ` pour la table ${t.numero}` : ""}.`, "commande"); break; }
        const aPreciser = t.enAttente.filter((x) => x.aPreciser);
        if (aPreciser.length) { dire(2, `À préciser avant l'envoi : ${aPreciser.map((x) => x.nom).join(", ")}.`, "commande"); break; }
        // Sécurité : un plat signalé pour une allergie ne part jamais sans confirmation explicite
        const aConfirmer = t.enAttente.filter((x) => x.alerte && !x.confirme);
        if (aConfirmer.length && !a.confirmer) {
          dire(1, `Allergie : confirme ou annule ${aConfirmer.map((x) => `${x.nom} (${x.alerte.join(", ")})`).join(", ")}. Dis « envoie quand même » pour confirmer.`, "allergie");
          break;
        }
        for (const l of aConfirmer) { l.confirme = true; noter("allergie_confirmee", `${l.nom}, table ${t.numero}`); }
        for (const destination of ["bar", "cuisine"]) {
          const lignes = t.enAttente.filter((x) => x.destination === destination);
          if (!lignes.length) continue;
          etat.tickets.push({ id: "T" + ++etat.compteur, table: t.numero, destination, lignes, heure: maintenant, statut: "a_faire" });
          dire(2, `Nouveau bon ${destination === "bar" ? "bar" : "cuisine"}, table ${t.numero} : ${lignes.map(decrireLigne).join(", ")}.`, destination === "bar" ? "bon_bar" : "bon_cuisine");
        }
        t.envoyees.push(...t.enAttente);
        t.enAttente = [];
        dire(3, `Envoyé, table ${t.numero}.`, "commande");
        noter("envoi", `table ${t.numero}`);
        break;
      }

      case "annuler": {
        const t = table(a.table, false);
        if (!t) { dire(2, "Table introuvable pour l'annulation.", "annulation"); break; }
        const p = trouverProduit(etat, a);
        if (!p) { dire(2, "Produit à annuler introuvable.", "annulation"); break; }
        // Bouton « − » de l'écran : retire UN exemplaire, seulement parmi les articles pas encore envoyés
        if (a.unite === true) {
          const j = t.enAttente.findLastIndex((x) => x.produitId === p.id);
          if (j < 0) { dire(2, `${p.nom} : rien à retirer avant l'envoi, table ${t.numero}.`, "annulation"); break; }
          if (t.enAttente[j].quantite > 1) t.enAttente[j].quantite -= 1;
          else t.enAttente.splice(j, 1);
          dire(3, `Retiré : 1 ${p.nom}, table ${t.numero}.`, "annulation");
          noter("annulation", `1 ${p.nom}, table ${t.numero}`);
          break;
        }
        // Pour une correction, on retire d'abord la ligne la plus récente
        let i = a.silencieux ? t.enAttente.findLastIndex((x) => x.produitId === p.id) : t.enAttente.findIndex((x) => x.produitId === p.id);
        if (i >= 0) t.enAttente.splice(i, 1);
        else {
          i = t.envoyees.findIndex((x) => x.produitId === p.id);
          if (i < 0) { dire(2, `${p.nom} n'est pas commandé à la table ${t.numero}.`, "annulation"); break; }
          const [ligne] = t.envoyees.splice(i, 1);
          for (const ticket of etat.tickets) ticket.lignes = ticket.lignes.filter((x) => x.id !== ligne.id);
          etat.tickets = etat.tickets.filter((ticket) => ticket.lignes.length);
        }
        dire(2, `Annulé : ${p.nom}, table ${t.numero}.`, "annulation");
        noter("annulation", `${p.nom}, table ${t.numero}`);
        break;
      }

      // « On annule tout pour la 52 » : vide toute la commande et retire les bons du bar et de la cuisine.
      // La table reste ouverte (couverts et allergies sont gardés).
      case "annuler_tout": {
        const t = table(a.table, false);
        if (!t) { dire(2, a.table ? `Table ${a.table} introuvable.` : "Tout annuler : pour quelle table ?", "annulation"); break; }
        const articles = [...t.enAttente, ...t.envoyees].reduce((s, l) => s + l.quantite, 0);
        const bons = etat.tickets.filter((ticket) => ticket.table === t.numero).length;
        t.enAttente = [];
        t.envoyees = [];
        etat.tickets = etat.tickets.filter((ticket) => ticket.table !== t.numero);
        if (!articles) { dire(3, `Table ${t.numero} : rien à annuler.`, "annulation"); break; }
        dire(2, `Table ${t.numero} : tout annulé, ${articles} article${articles > 1 ? "s" : ""}${bons ? ", bons retirés du bar et de la cuisine" : ""}.`, "annulation");
        noter("annulation_totale", `table ${t.numero}, ${articles} article(s)`);
        break;
      }

      case "rupture": {
        const p = trouverProduit(etat, a);
        if (!p) { dire(2, "Produit épuisé introuvable sur la carte.", "rupture"); break; }
        if (!etat.epuises.includes(p.id)) etat.epuises.push(p.id);
        dire(3, `Noté : ${p.nom} épuisé.`, "rupture");
        noter("rupture", p.nom);
        break;
      }

      case "reappro": {
        const p = trouverProduit(etat, a);
        if (!p) { dire(2, "Produit introuvable sur la carte.", "rupture"); break; }
        etat.epuises = etat.epuises.filter((id) => id !== p.id);
        dire(3, `${p.nom} de nouveau disponible.`, "rupture");
        noter("reappro", p.nom);
        break;
      }

      default:
        dire(3, "Je n'ai pas compris.", "systeme");
    }
  }

  messages.sort((x, y) => x.priorite - y.priorite);
  return { etat, messages };
}

export function marquerPret(etatSource, ticketId, maintenant = new Date().toISOString(), auteur = null) {
  const etat = structuredClone(etatSource);
  const ticket = etat.tickets.find((t) => t.id === ticketId);
  if (!ticket) return { etat, messages: [] };
  ticket.statut = "pret";
  ticket.pretA = maintenant;
  // La durée de préparation est gardée dans le journal : les statistiques la retrouvent même après l'encaissement
  const minutes = Math.max(0, Math.round((new Date(maintenant) - new Date(ticket.heure)) / 60000));
  etat.journal.push({ heure: maintenant, type: "pret", detail: `table ${ticket.table}, ${ticket.destination}`, destination: ticket.destination, minutes, ...(auteur ? { par: auteur } : {}) });
  const lieu = ticket.destination === "bar" ? "au bar" : "en cuisine";
  // Le message va au serveur de la table (s'il est connu), pas à toute la salle
  const pour = (Object.hasOwn(etat.tables, ticket.table) && etat.tables[ticket.table].serveur) || null;
  return { etat, messages: [{ priorite: 2, texte: `${ticket.table}, prête ${lieu}.`, categorie: ticket.destination === "bar" ? "pret_bar" : "pret_cuisine", ...(pour ? { pour } : {}) }] };
}

// ---------- Addition et encaissement ----------
export const MODES_PAIEMENT = { carte: "carte", especes: "espèces", autre: "autre moyen" };
const arrondi = (n) => Math.round(n * 100) / 100;

export function totalTable(etat, numero) {
  if (!tableExiste(etat, numero)) return 0;
  const t = etat.tables[numero];
  const prix = (id) => etat.produits.find((p) => p.id === id)?.prix || 0;
  return arrondi([...t.enAttente, ...t.envoyees].reduce((s, l) => s + prix(l.produitId) * l.quantite, 0));
}

// Encaisse la table puis la ferme. Refusé s'il reste des articles non envoyés.
export function encaisser(etatSource, numero, mode, maintenant = new Date().toISOString(), auteur = null) {
  const etat = structuredClone(etatSource);
  etat.encaissements ||= [];
  if (!tableExiste(etat, numero)) return { etat: etatSource, messages: [{ priorite: 2, texte: "Table introuvable.", categorie: "systeme" }] };
  if (typeof mode !== "string" || !Object.hasOwn(MODES_PAIEMENT, mode)) return { etat: etatSource, messages: [{ priorite: 2, texte: "Moyen de paiement inconnu.", categorie: "systeme" }] };
  const t = etat.tables[numero];
  if (t.enAttente.length) return { etat: etatSource, messages: [{ priorite: 2, texte: `Table ${numero} : envoyez ou annulez d'abord les articles en attente.`, categorie: "commande" }] };
  const montant = totalTable(etat, numero);
  const articles = t.envoyees.reduce((s, l) => s + l.quantite, 0);
  const lignes = t.envoyees.map((l) => ({ nom: l.nom, quantite: l.quantite }));
  etat.encaissements.push({ heure: maintenant, table: numero, montant, mode, articles, couverts: t.couverts || null, lignes, ...(auteur ? { par: auteur } : {}) });
  etat.journal.push({ heure: maintenant, type: "encaissement", detail: `table ${numero}, ${montant.toFixed(2)} €, ${MODES_PAIEMENT[mode]}`, ...(auteur ? { par: auteur } : {}) });
  const ferme = fermerTable(etat, numero, maintenant, auteur);
  return { etat: ferme, messages: [{ priorite: 3, texte: `Table ${numero} encaissée : ${montant.toFixed(2).replace(".", ",")} euros, ${MODES_PAIEMENT[mode]}.`, categorie: "commande" }] };
}

// ---------- Statistiques du service (pour le directeur) ----------
export function statistiques(etat) {
  const enc = etat.encaissements || [];
  const ca = arrondi(enc.reduce((s, e) => s + e.montant, 0));
  const parMode = Object.fromEntries(Object.keys(MODES_PAIEMENT).map((m) => [m, arrondi(enc.filter((e) => e.mode === m).reduce((s, e) => s + e.montant, 0))]));
  const couverts = enc.reduce((s, e) => s + (e.couverts || 0), 0);
  const attente = (destination) => {
    const durees = etat.journal.filter((j) => j.type === "pret" && j.destination === destination && Number.isFinite(j.minutes)).map((j) => j.minutes);
    return durees.length ? Math.round(durees.reduce((s, d) => s + d, 0) / durees.length) : null;
  };
  const compter = (types) => {
    const n = {};
    for (const j of etat.journal) if (types.includes(j.type)) { const nom = j.detail.split(",")[0]; n[nom] = (n[nom] || 0) + 1; }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nom, fois]) => ({ nom, fois }));
  };
  // Le plus demandé : tables encaissées + articles déjà envoyés des tables encore ouvertes
  const vendus = {};
  const lignesVendues = [...enc.flatMap((e) => e.lignes || []), ...Object.values(etat.tables).flatMap((t) => t.envoyees)];
  for (const l of lignesVendues) vendus[l.nom] = (vendus[l.nom] || 0) + l.quantite;
  return {
    ca, parMode, tables: enc.length, couverts,
    ticketMoyen: enc.length ? arrondi(ca / enc.length) : null,
    parCouvert: couverts ? arrondi(ca / couverts) : null,
    attenteBar: attente("bar"), attenteCuisine: attente("cuisine"),
    ruptures: compter(["rupture", "rupture_evitee"]),
    plusVendus: Object.entries(vendus).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nom, quantite]) => ({ nom, quantite })),
  };
}

// ---------- Export du service (CSV pour un tableur) ----------
// Une case qui commence par = + - @ serait exécutée comme une formule par le tableur
// (injection de formule) : on la neutralise avec une apostrophe.
export function celluleCSV(valeur) {
  let v = String(valeur ?? "");
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function exportCSV(etat) {
  const lignes = [["heure", "type", "detail", "par"]];
  for (const j of etat.journal) lignes.push([j.heure, j.type, j.detail, j.par || ""]);
  lignes.push([], ["encaissements"], ["heure", "table", "montant", "mode", "articles", "couverts", "par"]);
  for (const e of etat.encaissements || []) lignes.push([e.heure, e.table, e.montant.toFixed(2).replace(".", ","), MODES_PAIEMENT[e.mode] || e.mode, e.articles, e.couverts ?? "", e.par || ""]);
  return "\ufeff" + lignes.map((l) => l.map(celluleCSV).join(";")).join("\r\n");
}

export function fermerTable(etatSource, numero, maintenant = new Date().toISOString(), auteur = null) {
  const etat = structuredClone(etatSource);
  if (!tableExiste(etat, numero)) return etat;
  delete etat.tables[numero];
  etat.tickets = etat.tickets.filter((t) => t.table !== numero);
  etat.journal.push({ heure: maintenant, type: "fermeture", detail: `table ${numero}`, ...(auteur ? { par: auteur } : {}) });
  return etat;
}

// ---------- Carte reçue d'un téléphone : contrôlée et bornée ----------
// Le serveur ne fait jamais confiance à une carte envoyée : chaque champ est recopié, typé et coupé.
export const PRODUITS_MAX = 1000;
export function produitsPropres(liste) {
  if (!Array.isArray(liste)) return [];
  const texte = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
  const ids = new Set();
  const propres = [];
  for (const p of liste.slice(0, PRODUITS_MAX)) {
    if (!p || typeof p !== "object") continue;
    const id = texte(p.id, 40);
    const nom = texte(p.nom, 80);
    if (!id || !nom || ids.has(id)) continue;
    ids.add(id);
    const prix = typeof p.prix === "number" && Number.isFinite(p.prix) && p.prix >= 0 && p.prix <= 100000 ? Math.round(p.prix * 100) / 100 : null;
    const tableau = (v, n, max) => (Array.isArray(v) ? v.slice(0, n).map((x) => texte(x, max)).filter(Boolean) : []);
    propres.push({
      id, nom,
      categorie: texte(p.categorie, 40) || "Divers",
      prix,
      destination: p.destination === "bar" ? "bar" : "cuisine",
      allergenes: tableau(p.allergenes, 20, 40).map(normaliser).filter(Boolean),
      formats: tableau(p.formats, 10, 30),
    });
  }
  return propres;
}

// ---------- Point d'entrée unique : une opération du service ----------
// Le même code tourne sur le téléphone (réponse immédiate, mode hors ligne) et sur le serveur
// (/api/carnet), qui fait foi : c'est lui qui écrit dans le carnet commun.
//   { type: "actions", actions }      phrase ou boutons (actions déjà filtrées par les droits)
//   { type: "pret", ticket }           bon prêt au bar ou en cuisine
//   { type: "encaisser", table, mode } addition payée
//   { type: "fermer", table }          table fermée sans encaissement
//   { type: "carte", produits }        nouvelle carte
export function appliquerOperation(etatSource, op, maintenant = new Date().toISOString(), auteur = null) {
  switch (op?.type) {
    case "actions": return appliquerActions(etatSource, Array.isArray(op.actions) ? op.actions : [], maintenant, auteur);
    case "pret": return marquerPret(etatSource, op.ticket, maintenant, auteur);
    case "encaisser": return encaisser(etatSource, op.table, op.mode, maintenant, auteur);
    case "fermer": return { etat: fermerTable(etatSource, op.table, maintenant, auteur), messages: [] };
    case "carte": {
      const produits = produitsPropres(op.produits);
      if (!produits.length) return { etat: etatSource, messages: [{ priorite: 2, texte: "Carte vide ou illisible.", categorie: "systeme" }] };
      const etat = structuredClone(etatSource);
      etat.produits = produits;
      etat.epuises = etat.epuises.filter((id) => produits.some((p) => p.id === id));
      return { etat, messages: [{ priorite: 3, texte: `Carte chargée : ${produits.length} produits.`, categorie: "systeme" }] };
    }
    default: return { etat: etatSource, messages: [{ priorite: 3, texte: "Opération inconnue.", categorie: "systeme" }] };
  }
}
