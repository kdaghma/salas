// Tests sans navigateur ni clé Mistral : node tests/test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parserCSV, etatInitial, appliquerActions, marquerPret, fermerTable, alternative } from "../logique.js";
import { nettoyer, POST as comprendre } from "../api/comprendre.js";

let ok = 0;
const test = async (nom, fn) => { await fn(); ok++; console.log("✓", nom); };

const csv = readFileSync(new URL("../carte-exemple.csv", import.meta.url), "utf8");
const { produits, erreurs } = parserCSV(csv);

await test("la carte d'exemple se charge sans erreur", () => {
  assert.equal(erreurs.length, 0);
  assert.equal(produits.length, 20);
  const vin = produits.find((p) => p.id === "VIN-088");
  assert.deepEqual(vin.formats, ["bouteille", "verre"]);
  assert.equal(vin.destination, "bar");
  assert.deepEqual(produits.find((p) => p.id === "DES-001").allergenes, ["gluten", "lait", "oeufs"]);
});

await test("CSV avec virgules, guillemets et en-têtes accentués", () => {
  const r = parserCSV('Nom,Catégorie,Prix,Allergènes\n"Pâtes, sauce tomate",Plats,"12,5",gluten\n,Plats,3,\n');
  assert.equal(r.produits.length, 1);
  assert.equal(r.produits[0].nom, "Pâtes, sauce tomate");
  assert.equal(r.produits[0].prix, 12.5);
  assert.equal(r.erreurs.length, 1);
});

let etat = etatInitial(produits);
const appliquer = (actions) => { const r = appliquerActions(etat, actions, "2026-12-07T20:00:00.000Z"); etat = r.etat; return r.messages; };

await test("ouvrir une table", () => {
  const m = appliquer([{ type: "ouvrir_table", table: "52", couverts: 4 }]);
  assert.equal(etat.tables["52"].couverts, 4);
  assert.match(m[0].texte, /Table 52 ouverte, 4 couverts/);
});

await test("un format manquant déclenche une question, puis la précision remplace la ligne", () => {
  let m = appliquer([{ type: "commande", table: "52", lignes: [{ produit_id: "PLT-014", quantite: 2, modificateurs: ["saignante"] }, { produit_id: "VIN-088", quantite: 1 }] }]);
  assert.ok(m.some((x) => x.texte === "Côtes-du-rhône : bouteille ou verre ?"));
  assert.equal(etat.tables["52"].enAttente.length, 2);
  m = appliquer([{ type: "envoyer", table: "52" }]);
  assert.match(m[0].texte, /À préciser avant l'envoi/);
  appliquer([{ type: "commande", table: "52", lignes: [{ produit_id: "VIN-088", quantite: 1, format: "Bouteille" }] }]);
  assert.equal(etat.tables["52"].enAttente.length, 2);
  assert.equal(etat.tables["52"].enAttente[1].format, "bouteille");
});

await test("l'envoi crée un bon pour le bar et un pour la cuisine", () => {
  appliquer([{ type: "envoyer", table: "52" }]);
  assert.equal(etat.tickets.length, 2);
  assert.deepEqual(etat.tickets.map((t) => t.destination).sort(), ["bar", "cuisine"]);
  assert.equal(etat.tables["52"].enAttente.length, 0);
});

await test("rupture : le produit est refusé et une alternative proche est proposée", () => {
  appliquer([{ type: "rupture", produit_id: "VIN-088" }]);
  assert.equal(alternative(etat, produits.find((p) => p.id === "VIN-088")).id, "VIN-092");
  const m = appliquer([{ type: "commande", table: "12", lignes: [{ produit_id: "VIN-088", quantite: 1, format: "bouteille" }] }]);
  assert.equal(m[0].texte, "Côtes-du-rhône épuisé. Propose Crozes-hermitage.");
  assert.equal(etat.tables["12"].enAttente.length, 0);
  assert.equal(etat.journal.filter((j) => j.type === "rupture_evitee").length, 1);
  appliquer([{ type: "reappro", nom: "côtes du rhône" }]);
  assert.equal(etat.epuises.length, 0);
});

await test("allergie : alerte prioritaire sur un plat commandé, et sur les plats déjà commandés", () => {
  appliquer([{ type: "allergie", table: "8", allergenes: ["Gluten"] }]);
  let m = appliquer([{ type: "commande", table: "8", lignes: [{ nom: "tarte fine aux pommes", quantite: 1 }] }]);
  assert.equal(m[0].priorite, 1);
  assert.match(m[0].texte, /Attention, gluten : Tarte fine aux pommes, table 8/);
  m = appliquer([{ type: "envoyer", table: "8" }]);
  assert.equal(m[0].priorite, 1);
  assert.match(m[0].texte, /confirme ou annule Tarte fine aux pommes \(gluten\)/);
  assert.equal(etat.tables["8"].enAttente.length, 1);
  appliquer([{ type: "envoyer", table: "8", confirmer: true }]);
  assert.equal(etat.tables["8"].enAttente.length, 0);
  assert.ok(etat.journal.some((j) => j.type === "allergie_confirmee"));
  etat = fermerTable(etat, "8");
  appliquer([{ type: "commande", table: "9", lignes: [{ produit_id: "ENT-003", quantite: 1 }] }]);
  m = appliquer([{ type: "allergie", table: "9", allergenes: ["lait"] }]);
  assert.ok(m.some((x) => x.priorite === 1 && x.texte.includes("Soupe à l'oignon déjà commandé")));
});

await test("annuler une ligne déjà envoyée la retire du bon", () => {
  appliquer([{ type: "annuler", table: "52", produit_id: "PLT-014" }]);
  assert.equal(etat.tickets.filter((t) => t.destination === "cuisine").length, 0);
  assert.equal(etat.tables["52"].envoyees.length, 1);
});

await test("tout annuler : vide la table et retire tous ses bons", () => {
  appliquer([{ type: "ouvrir_table", table: "30", couverts: 2 }, { type: "allergie", table: "30", allergenes: ["lait"] }]);
  appliquer([{ type: "commande", table: "30", lignes: [{ produit_id: "PLT-015", quantite: 2 }, { produit_id: "BAR-002", quantite: 1 }] }]);
  appliquer([{ type: "envoyer", table: "30" }]);
  appliquer([{ type: "commande", table: "30", lignes: [{ produit_id: "DES-003", quantite: 1 }] }]);
  assert.equal(etat.tickets.filter((t) => t.table === "30").length, 2);
  const m = appliquer([{ type: "annuler_tout", table: "30" }]);
  assert.equal(m[0].texte, "Table 30 : tout annulé, 4 articles, bons retirés du bar et de la cuisine.");
  assert.equal(etat.tables["30"].enAttente.length, 0);
  assert.equal(etat.tables["30"].envoyees.length, 0);
  assert.equal(etat.tickets.filter((t) => t.table === "30").length, 0);
  assert.ok(etat.tickets.some((t) => t.table === "52"), "les bons des autres tables restent");
  assert.deepEqual(etat.tables["30"].allergies, ["lait"]);
  assert.match(appliquer([{ type: "annuler_tout", table: null }])[0].texte, /pour quelle table/);
  assert.equal(nettoyer([{ type: "annuler_tout", table: 30 }])[0].type, "annuler_tout");
});

await test("bon prêt : message court pour le serveur", () => {
  const bar = etat.tickets.find((t) => t.destination === "bar");
  const r = marquerPret(etat, bar.id);
  assert.equal(r.messages[0].texte, "52, prête au bar.");
  etat = fermerTable(r.etat, "52");
  assert.equal(etat.tables["52"], undefined);
  assert.equal(etat.tickets.filter((t) => t.table === "52").length, 0);
});

await test("produit inconnu et action inconnue", () => {
  const m = appliquer([{ type: "commande", table: "3", lignes: [{ nom: "pizza hawaïenne" }] }, { type: "nimporte" }]);
  assert.ok(m.some((x) => x.texte.includes("introuvable sur la carte")));
  assert.ok(m.some((x) => x.texte === "Je n'ai pas compris."));
});

await test("nettoyer() filtre la sortie de l'IA", () => {
  assert.deepEqual(nettoyer("n'importe quoi"), [{ type: "inconnu" }]);
  const r = nettoyer([{ type: "commande", table: 12, lignes: [{ produit_id: "X", quantite: "500" }] }, { type: "pirater" }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].table, "12");
  assert.equal(r[0].lignes[0].quantite, 99);
});

await test("/api/comprendre : code, appel Mistral simulé et réponse", async () => {
  process.env.APP_CODE = "test";
  process.env.MISTRAL_API_KEY = "cle-factice";
  const requete = (code, corps) => new Request("http://x/api/comprendre", { method: "POST", headers: { "x-code-acces": code, "content-type": "application/json" }, body: JSON.stringify(corps) });

  assert.equal((await comprendre(requete("faux", { texte: "x" }))).status, 401);

  let envoye;
  globalThis.fetch = async (url, options) => {
    envoye = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ actions: [{ type: "ouvrir_table", table: "52", couverts: 4 }] }) } }] }), { status: 200 });
  };
  const rep = await comprendre(requete("test", { texte: "table 52, 4 personnes", carte: [{ id: "A", nom: "Café", categorie: "Bar", formats: [] }], tables: [] }));
  const data = await rep.json();
  assert.equal(rep.status, 200);
  assert.equal(data.actions[0].type, "ouvrir_table");
  assert.equal(envoye.response_format.type, "json_object");
  assert.match(envoye.messages[1].content, /A \| Café/);
});

// ---------- Comptes, droits, écoute ----------
const C = await import("../comptes.js");
const { tableExiste } = await import("../logique.js");

let equipe = C.equipeInitiale();
let directeur;
await test("installation : un seul directeur au départ, impossible de réinstaller", () => {
  const r = C.installer(equipe, { nom: "  Khal  ", pinHash: "h1", codeServeur: "abc" });
  assert.equal(r.erreur, null);
  equipe = r.equipe;
  directeur = equipe.comptes[0];
  assert.equal(directeur.nom, "Khal");
  assert.equal(directeur.roleId, C.DIRECTEUR);
  assert.equal(equipe.reglages.codeServeur, "abc");
  assert.match(C.installer(equipe, { nom: "Pirate", pinHash: "h" }).erreur, /déjà installée/);
});

let serveur, barman;
await test("seul le directeur modifie l'équipe, les droits et les réglages", () => {
  let r = C.enregistrerCompte(equipe, directeur, { nom: "Léa", roleId: "serveur", pinHash: "h2" });
  equipe = r.equipe;
  r = C.enregistrerCompte(equipe, directeur, { nom: "Tom", roleId: "barman", pinHash: "h3" });
  equipe = r.equipe;
  serveur = equipe.comptes.find((c) => c.nom === "Léa");
  barman = equipe.comptes.find((c) => c.nom === "Tom");
  const refus = /Seul le directeur/;
  assert.match(C.enregistrerRole(equipe, serveur, { nom: "Pirate", droits: ["carte"], ecoute: [] }).erreur, refus);
  assert.match(C.enregistrerCompte(equipe, serveur, { id: serveur.id, nom: "Léa", roleId: C.DIRECTEUR }).erreur, refus);
  assert.match(C.enregistrerReglages(equipe, barman, { codeServeur: "x" }).erreur, refus);
  assert.match(C.supprimerCompte(equipe, serveur, directeur.id).erreur, refus);
  // Un faux compte « directeur » qui n'existe pas dans l'équipe est refusé aussi
  assert.match(C.enregistrerReglages(equipe, { id: "X", roleId: C.DIRECTEUR }, { codeServeur: "x" }).erreur, refus);
});

await test("type de poste personnalisé : droits et écoute filtrés, directeur intouchable", () => {
  let r = C.enregistrerRole(equipe, directeur, { nom: "Sommelier", droits: ["commander", "ruptures", "admin", "__proto__"], ecoute: ["rupture", "pirate"] });
  assert.equal(r.erreur, null);
  equipe = r.equipe;
  const sommelier = equipe.roles.find((x) => x.nom === "Sommelier");
  assert.deepEqual(sommelier.droits, ["commander", "ruptures"]);
  assert.deepEqual(sommelier.ecoute, ["rupture"]);
  assert.match(C.enregistrerRole(equipe, directeur, { nom: "sommelier", droits: [], ecoute: [] }).erreur, /existe déjà/);
  r = C.enregistrerRole(equipe, directeur, { id: C.DIRECTEUR, nom: "Directeur", droits: [], ecoute: ["allergie"] });
  equipe = r.equipe;
  assert.equal(equipe.roles.find((x) => x.id === C.DIRECTEUR).droits.length, C.DROITS.length);
  assert.deepEqual(equipe.roles.find((x) => x.id === C.DIRECTEUR).ecoute, ["allergie"]);
  assert.match(C.supprimerRole(equipe, directeur, C.DIRECTEUR).erreur, /ne peut pas être supprimé/);
  assert.match(C.supprimerRole(equipe, directeur, "serveur").erreur, /utilisent encore/);
  assert.equal(C.supprimerRole(equipe, directeur, sommelier.id).erreur, null);
});

await test("il reste toujours un directeur, et on ne peut pas se supprimer soi-même", () => {
  assert.match(C.supprimerCompte(equipe, directeur, directeur.id).erreur, /propre compte/);
  assert.match(C.enregistrerCompte(equipe, directeur, { id: directeur.id, nom: "Khal", roleId: "serveur" }).erreur, /au moins un directeur/);
  assert.match(C.enregistrerCompte(equipe, directeur, { nom: "khal", roleId: "serveur", pinHash: "h" }).erreur, /existe déjà/);
  assert.match(C.enregistrerCompte(equipe, directeur, { nom: "Sans PIN", roleId: "serveur" }).erreur, /code PIN/);
});

await test("droits : les actions interdites sont retirées et expliquées", () => {
  const roleBarman = C.roleDe(equipe, barman);
  const roleServeur = C.roleDe(equipe, serveur);
  let r = C.filtrerActions([{ type: "commande", table: "5" }, { type: "rupture", produit_id: "BAR-002" }], roleBarman);
  assert.deepEqual(r.autorisees.map((a) => a.type), ["rupture"]);
  assert.match(r.messages[0].texte, /non autorisé pour Barman/);
  assert.equal(r.messages[0].categorie, "systeme");
  r = C.filtrerActions([{ type: "envoyer", table: "5", confirmer: true }], roleBarman);
  assert.equal(r.autorisees.length, 0);
  // Serveur sans le droit de confirmer une allergie : l'envoi part sans confirmation (donc bloqué par logique.js)
  const sansConfirmation = { ...roleServeur, droits: roleServeur.droits.filter((d) => d !== "confirmer_allergie") };
  r = C.filtrerActions([{ type: "envoyer", table: "5", confirmer: true }], sansConfirmation);
  assert.equal(r.autorisees[0].confirmer, false);
  assert.match(r.messages[0].texte, /Confirmer une allergie/);
  assert.equal(C.filtrerActions([{ type: "annuler_tout", table: "5" }], null).autorisees.length, 0);
});

await test("écoute : chaque poste n'entend que ce que le directeur a choisi", () => {
  const roleBarman = C.roleDe(equipe, barman);
  assert.equal(C.entend(roleBarman, "bon_bar"), true);
  assert.equal(C.entend(roleBarman, "commande"), false);
  assert.equal(C.entend(roleBarman, "systeme"), true);
  assert.deepEqual(C.vuesAutorisees(roleBarman), ["bar", "carte"]);
  assert.ok(C.vuesAutorisees(C.roleDe(equipe, directeur)).includes("equipe"));
  assert.ok(!C.vuesAutorisees(C.roleDe(equipe, serveur)).includes("equipe"));
});

await test("messages classés par catégorie, nouveaux bons annoncés, auteur dans le journal", () => {
  let e = etatInitial(produits);
  const r1 = appliquerActions(e, [{ type: "commande", table: "7", lignes: [{ produit_id: "BAR-002" }, { produit_id: "PLT-015" }] }, { type: "envoyer", table: "7" }], "2026-12-08T20:00:00.000Z", "Léa");
  const categories = r1.messages.map((m) => m.categorie);
  assert.ok(categories.includes("bon_bar") && categories.includes("bon_cuisine") && categories.includes("commande"));
  assert.ok(r1.messages.some((m) => m.texte === "Nouveau bon bar, table 7 : 1 Mojito."));
  assert.equal(r1.etat.journal.at(-1).par, "Léa");
  const bon = r1.etat.tickets.find((t) => t.destination === "cuisine");
  assert.equal(marquerPret(r1.etat, bon.id).messages[0].categorie, "pret_cuisine");
});

// ---------- Sécurité ----------
await test("sécurité : numéros de table piégés refusés (pollution de prototype)", () => {
  let e = etatInitial(produits);
  for (const piege of ["__proto__", "constructor", "", "<img src=x>", "1".repeat(20), "toString"]) {
    const r = appliquerActions(e, [{ type: "ouvrir_table", table: piege, couverts: 2 }, { type: "commande", table: piege, lignes: [{ produit_id: "BAR-003" }] }]);
    e = r.etat;
  }
  assert.equal({}.polluee, undefined);
  assert.equal(Object.getPrototypeOf(e.tables), Object.prototype);
  // « constructor » et « toString » sont des noms valides : ils deviennent de vraies tables, sans rien casser
  assert.deepEqual(Object.keys(e.tables).sort(), ["constructor", "toString"]);
  assert.equal(tableExiste(e, "__proto__"), false);
  assert.equal(tableExiste(etatInitial(), "constructor"), false);
});

await test("sécurité : quantités et couverts bornés, textes de l'IA raccourcis", () => {
  const r = appliquerActions(etatInitial(produits), [{ type: "ouvrir_table", table: "4", couverts: -3 }, { type: "commande", table: "4", lignes: [{ produit_id: "BAR-003", quantite: 100000 }] }]);
  assert.equal(r.etat.tables["4"].couverts, null);
  assert.equal(r.etat.tables["4"].enAttente[0].quantite, 99);
  const n = nettoyer([{ type: "ouvrir_table", table: "4", couverts: -2, allergenes: ["x".repeat(500)] }]);
  assert.equal(n[0].couverts, null);
  assert.equal(n[0].allergenes[0].length, 40);
});

await test("sécurité : code PIN trop simple refusé", () => {
  for (const faible of ["1234", "0000", "9876", "123", "12a4", "1234567"]) assert.ok(C.pinValide(faible), faible);
  for (const bon of ["2580", "7391", "135790"]) assert.equal(C.pinValide(bon), null, bon);
});

await test("sécurité : le serveur ne renvoie pas le détail des erreurs Mistral et refuse les gros envois", async () => {
  const requete = (corps, entetes = {}) => new Request("http://x/api/comprendre", { method: "POST", headers: { "x-code-acces": "test", "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) });
  const erreurConsole = console.error;
  console.error = () => {};
  globalThis.fetch = async () => new Response("secret interne de Mistral", { status: 401 });
  const rep = await comprendre(requete({ texte: "table 1" }));
  console.error = erreurConsole;
  const data = await rep.json();
  assert.equal(rep.status, 502);
  assert.ok(!JSON.stringify(data).includes("secret"));
  assert.equal((await comprendre(requete({ texte: "x" }, { "content-length": String(5 * 1024 * 1024) }))).status, 413);
});

console.log(`\n${ok} tests réussis`);
