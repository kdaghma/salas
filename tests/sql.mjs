// Tests du carnet commun (supabase/migrations/*.sql) sur une vraie base PostgreSQL, sans Supabase.
// Lancer : npm i --no-save @electric-sql/pglite   puis   node tests/sql.mjs
// (PGlite est un PostgreSQL complet qui tourne dans Node, sans rien installer d'autre.)
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

let PGlite;
try {
  const chemin = process.env.PGLITE_CHEMIN ? pathToFileURL(process.env.PGLITE_CHEMIN).href : "@electric-sql/pglite";
  ({ PGlite } = await import(chemin));
} catch {
  console.log("PGlite absent : tests SQL ignorés (npm i --no-save @electric-sql/pglite pour les lancer).");
  process.exit(0);
}

const db = new PGlite();
// Rôles qui existent dans Supabase. service_role (la clé secrète, gardée dans Vercel) passe outre la RLS,
// mais n'a AUCUN droit sur les tables tant qu'on ne les lui donne pas : le projet est réglé sans accès
// automatique aux nouvelles tables, exactement comme ici.
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;`);
// Ce que Supabase Auth fournit : la table des comptes et auth.uid() (l'identifiant de la session)
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
`);
// Les migrations, dans l'ordre de leur horodatage (comme npx supabase db push)
const dossier = new URL("../supabase/migrations/", import.meta.url);
const migrations = readdirSync(dossier).filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)).sort();
assert.ok(migrations.length >= 1, "au moins une migration");
const toutes = () => migrations.map((f) => readFileSync(new URL(f, dossier), "utf8")).join("\n");
await db.exec(toutes());
// Le script doit pouvoir être relancé sans erreur
await db.exec(toutes());

let ok = 0;
const test = async (nom, fn) => { await fn(); ok++; console.log("✓", nom); };
const un = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const lire = async (depuis = {}) => (await un(
  "select carnet_lire($1, $2, $3, $4, $5, $6) as r",
  ["principal", depuis.service ?? null, depuis.evenement ?? 0, depuis.encaissement ?? 0, depuis.message ?? 0, depuis.carte ?? -1],
)).r;
const appliquer = async (a) => (await un(
  "select carnet_appliquer($1, $2, $3, $4, $5, $6, $7, $8, $9) as r",
  [a.service, a.version, JSON.stringify(a.etat), JSON.stringify(a.journal || []), JSON.stringify(a.encaissements || []),
    JSON.stringify(a.messages || []), a.actionId, a.appareil || null, a.carte ? JSON.stringify(a.carte) : null],
)).r;

const vivant = (tables = {}) => ({ tables, tickets: [], epuises: [], compteur: 0 });

await test("la première lecture crée le restaurant et un service vide", async () => {
  const r = await lire();
  assert.equal(r.version, 0);
  assert.deepEqual(r.etat.tables, {});
  assert.deepEqual(r.carte, []);
  assert.match(r.canal, /^[0-9a-f]{32}$/);
  const n = await un("select count(*)::int as n from services where ferme_a is null");
  assert.equal(n.n, 1);
});

await test("écriture : version + 1, journal, messages et carte enregistrés", async () => {
  const { service } = await lire();
  const r = await appliquer({
    service, version: 0, etat: vivant({ 12: { numero: "12", couverts: 2, serveur: "Léa", allergies: [], enAttente: [], envoyees: [] } }),
    journal: [{ heure: "2026-12-15T19:00:00Z", type: "ouverture", detail: "table 12" }],
    messages: [{ priorite: 3, texte: "Table 12 ouverte.", categorie: "commande" }],
    actionId: "action-0001", appareil: "tel-A", carte: [{ id: "VIN-1", nom: "Brouilly" }],
  });
  assert.deepEqual(r, { statut: "ok", version: 1 });
  const l = await lire();
  assert.equal(l.version, 1);
  assert.equal(l.etat.tables["12"].serveur, "Léa");
  assert.equal(l.journal.length, 1);
  assert.equal(l.messages[0].appareil, "tel-A");
  assert.equal(l.carte[0].nom, "Brouilly");
  assert.equal(l.carte_version, 1);
  // Carte déjà connue du téléphone : elle n'est pas renvoyée
  assert.equal((await lire({ service, carte: 1 })).carte, null);
});

await test("deux écritures sur la même version : la seconde est refusée (conflit)", async () => {
  const { service, version } = await lire();
  assert.equal((await appliquer({ service, version, etat: vivant(), actionId: "action-0002" })).statut, "ok");
  const r = await appliquer({ service, version, etat: vivant({ 99: {} }), actionId: "action-0003" });
  assert.equal(r.statut, "conflit");
  assert.equal(r.version, version + 1);
});

await test("anti-doublon : la même action envoyée deux fois n'est appliquée qu'une fois", async () => {
  const { service, version } = await lire();
  const a = { service, version, etat: vivant(), actionId: "action-0004", messages: [{ priorite: 2, texte: "x", categorie: "rupture" }] };
  assert.equal((await appliquer(a)).statut, "ok");
  const r = await appliquer({ ...a, version: version + 1 });
  assert.equal(r.statut, "doublon");
  const n = await un("select count(*)::int as n from messages where texte = 'x'");
  assert.equal(n.n, 1);
});

await test("lecture par morceaux : seulement ce qui est nouveau depuis la dernière lecture", async () => {
  const l1 = await lire();
  const dernier = l1.messages.at(-1).id;
  const r = await lire({ service: l1.service, message: dernier, evenement: l1.journal.at(-1).id, carte: l1.carte_version });
  assert.equal(r.messages.length, 0);
  assert.equal(r.journal.length, 0);
});

await test("nouveau service : l'ancien est fermé, le téléphone repart de zéro", async () => {
  const avant = await lire();
  const { service } = (await un("select carnet_nouveau_service('principal') as r")).r;
  assert.notEqual(service, avant.service);
  const apres = await lire({ service: avant.service, message: 999999, evenement: 999999 });
  assert.equal(apres.service, service);
  assert.equal(apres.version, 0);
  assert.equal(apres.journal.length, 0);
  // Une écriture sur l'ancien service (téléphone en retard) est refusée
  const r = await appliquer({ service: avant.service, version: avant.version, etat: vivant(), actionId: "action-0005" });
  assert.equal(r.statut, "conflit");
});

await test("vues lisibles : tables, lignes de commande, épuisés", async () => {
  const { service, version } = await lire();
  await appliquer({
    service, version, actionId: "action-0006",
    etat: { tables: { 7: { numero: "7", couverts: 3, serveur: "Sam", allergies: ["gluten"], enAttente: [{ id: "L1", produitId: "P1", nom: "Tarte", quantite: 2 }], envoyees: [{ id: "L2", produitId: "P2", nom: "Vin", quantite: 1 }] } }, tickets: [], epuises: ["P9"], compteur: 2 },
  });
  const lignes = (await db.query("select statut, nom, quantite from v_lignes_commande order by id")).rows;
  assert.deepEqual(lignes, [{ statut: "en_attente", nom: "Tarte", quantite: 2 }, { statut: "envoyee", nom: "Vin", quantite: 1 }]);
  assert.equal((await un("select serveur from v_tables")).serveur, "Sam");
  assert.equal((await un("select produit_id from v_epuises")).produit_id, "P9");
});

await test("sécurité : les clés publiques ne lisent rien et n'appellent aucune fonction", async () => {
  await db.exec("grant usage on schema public to anon");
  await db.exec("set role anon");
  for (const sql of ["select * from services", "select * from messages", "select * from v_tables", "select carnet_lire('principal')", "select carnet_nouveau_service('principal')"]) {
    await assert.rejects(db.query(sql), /permission denied/, sql);
  }
  await db.exec("reset role");
  const rls = (await db.query("select relname from pg_class where relname in ('restaurants','services','evenements','encaissements','messages','actions_appliquees') and not relrowsecurity")).rows;
  assert.deepEqual(rls, [], "RLS activée partout");
});

await test("contrôles de la base : priorité 1 à 4, identifiant d'action, restaurant", async () => {
  const { service, version } = await lire();
  await assert.rejects(appliquer({ service, version, etat: vivant(), actionId: "action-0007", messages: [{ priorite: 5, texte: "x", categorie: "c" }] }));
  await assert.rejects(appliquer({ service, version, etat: vivant(), actionId: "court" }));
  await assert.rejects(db.query("select carnet_lire('Principal; drop table services')"));
  // Rien n'a été écrit par les tentatives refusées
  assert.equal((await lire()).version, version);
});

await test("effacement automatique : messages de plus de 7 jours", async () => {
  await db.exec("update messages set heure = now() - interval '8 days'");
  await db.exec("select carnet_nettoyer()");
  assert.equal((await un("select count(*)::int as n from messages")).n, 0);
});

// ---------- De bout en bout : deux téléphones, le vrai serveur (api/_carnet.js), la vraie base ----------
const { creerBase, traiterCarnet } = await import("../api/_carnet.js");
const { parserCSV } = await import("../logique.js");
const sync = await import("../synchro.js");

// Faux « Supabase » : l'API REST /rest/v1/rpc/<fonction> est traduite en appel SQL sur PGlite
const SIGNATURES = {
  carnet_lire: ["p_restaurant", "p_service", "p_evenement", "p_encaissement", "p_message", "p_carte_version"],
  carnet_appliquer: ["p_service", "p_version", "p_etat", "p_journal", "p_encaissements", "p_messages", "p_action_id", "p_appareil", "p_carte"],
  carnet_nouveau_service: ["p_restaurant"],
};
const fauxSupabase = async (url, options) => {
  const nom = url.split("/rpc/")[1];
  const args = JSON.parse(options.body);
  const valeurs = SIGNATURES[nom].map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k] ?? null));
  const r = await db.query(`select ${nom}(${valeurs.map((_, i) => `$${i + 1}`).join(", ")}) as r`, valeurs);
  return new Response(JSON.stringify(r.rows[0].r), { status: 200 });
};
const config = { url: "https://test.supabase.co", cle: "sb_secret_test", restaurant: "bout-en-bout", publique: "" };
const base = creerBase(config, fauxSupabase);
const serveur = async (corps) => (await traiterCarnet(corps, { base, config }))[1];

// Un téléphone : sa copie du carnet, sa file d'attente, son identifiant
const telephone = (appareil, nom) => {
  const t = { appareil, nom, carnet: sync.carnetVide(), attente: [], entendus: [] };
  t.lire = async () => {
    const rep = await serveur({ op: "lire", service: t.carnet.service, depuis: t.carnet.dernier, carte_version: t.carnet.carteVersion });
    const f = sync.fusionnerLecture(t.carnet, rep);
    t.carnet = f.carnet;
    t.entendus.push(...sync.messagesAEntendre(f.messages, { appareil, nom, ecoute: () => true }).map((m) => m.texte));
    return t.etat();
  };
  t.agir = (operation) => { t.attente.push({ id: sync.nouvelIdentifiant((n) => crypto.getRandomValues(new Uint8Array(n))), op: operation, auteur: nom }); };
  t.vider = async () => {
    while (t.attente.length) {
      const item = t.attente[0];
      const rep = await serveur({ op: "agir", action_id: item.id, appareil, auteur: nom, operation: item.op });
      assert.ok(["ok", "doublon"].includes(rep.statut), JSON.stringify(rep));
      t.attente.shift();
    }
    return t.lire();
  };
  t.etat = () => sync.etatDepuisCarnet(t.carnet, t.attente);
  return t;
};

await test("deux téléphones voient le même service : commande, bon cuisine, plat prêt pour le bon serveur", async () => {
  const lea = telephone("tel-lea", "Léa");
  const cuisine = telephone("tel-cuisine", "Marc");
  await lea.lire(); await cuisine.lire();
  const { produits } = parserCSV(readFileSync(new URL("../public/carte-exemple.csv", import.meta.url), "utf8"));
  lea.agir({ type: "carte", produits });
  lea.agir({ type: "actions", actions: [{ type: "ouvrir_table", table: "12", couverts: 2 }, { type: "commande", table: "12", lignes: [{ produit_id: "PLT-014", quantite: 2 }] }, { type: "envoyer", table: "12" }] });
  await lea.vider();

  const vu = await cuisine.lire();
  assert.equal(vu.produits.length, 20, "la carte est arrivée sur l'autre téléphone");
  assert.equal(vu.tables["12"].serveur, "Léa");
  assert.equal(vu.tables["12"].envoyees[0].quantite, 2);
  const bon = vu.tickets.find((t) => t.destination === "cuisine");
  assert.ok(bon, "le bon cuisine est visible en cuisine");
  assert.ok(cuisine.entendus.some((t) => t.startsWith("Nouveau bon cuisine, table 12")), "la cuisine entend le nouveau bon");

  cuisine.agir({ type: "pret", ticket: bon.id });
  await cuisine.vider();
  await lea.lire();
  assert.deepEqual(lea.entendus, ["12, prête en cuisine."], "Léa (serveuse de la table) entend que c'est prêt");
  const autre = telephone("tel-sam", "Sam");
  await autre.lire();
  cuisine.agir({ type: "actions", actions: [{ type: "rupture", produit_id: "VIN-088" }] });
  await cuisine.vider();
  await autre.lire(); await lea.lire();
  assert.deepEqual(autre.entendus, ["Noté : Côtes-du-rhône épuisé."], "Sam entend la rupture (et rien d'autre)");
});

await test("hors ligne : les actions attendent, puis passent dans l'ordre ; le serveur fait foi", async () => {
  const lea = telephone("tel-lea2", "Léa");
  const bar = telephone("tel-bar", "Inès");
  await lea.lire(); await bar.lire();
  bar.agir({ type: "actions", actions: [{ type: "reappro", produit_id: "VIN-088" }] });
  await bar.vider();
  await lea.lire();
  // Léa est hors ligne : elle commande un côtes-du-rhône… que le bar déclare épuisé pendant ce temps
  lea.agir({ type: "actions", actions: [{ type: "ouvrir_table", table: "30" }, { type: "commande", table: "30", lignes: [{ produit_id: "VIN-088", format: "verre" }] }] });
  assert.equal(lea.etat().tables["30"].enAttente.length, 1, "visible tout de suite sur son téléphone");
  bar.agir({ type: "actions", actions: [{ type: "rupture", produit_id: "VIN-088" }] });
  await bar.vider();
  // Retour du réseau
  const final = await lea.vider();
  assert.equal(final.tables["30"].enAttente.length, 0, "le serveur a appliqué la rupture : la commande n'est pas passée");
  // Renvoi de la même action (réponse perdue pendant la coupure) : ignoré
  const id = "renvoi-0000001";
  const op = { type: "actions", actions: [{ type: "commande", table: "30", lignes: [{ produit_id: "BAR-003" }] }] };
  assert.equal((await serveur({ op: "agir", action_id: id, appareil: "tel-lea2", operation: op })).statut, "ok");
  assert.equal((await serveur({ op: "agir", action_id: id, appareil: "tel-lea2", operation: op })).statut, "doublon");
  assert.equal((await lea.lire()).tables["30"].enAttente[0].quantite, 1);
});

await test("écritures simultanées : aucune n'est perdue", async () => {
  const a = telephone("tel-a", "A");
  await a.lire();
  const reponses = await Promise.all(Array.from({ length: 6 }, (_, i) => serveur({
    op: "agir", action_id: `simultane-${i}-xxxx`, appareil: "tel-a",
    operation: { type: "actions", actions: [{ type: "commande", table: "40", lignes: [{ produit_id: "BAR-003", quantite: 1 }] }] },
  })));
  assert.deepEqual(reponses.map((r) => r.statut), Array(6).fill("ok"));
  const t = (await a.lire()).tables["40"];
  assert.equal(t.enAttente.reduce((s, l) => s + l.quantite, 0), 6);
});

// ---------- Profils (page de connexion) : lus avec la clé publique, protégés par la RLS ----------
const LEA = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
// Exécute une requête comme le ferait l'API Supabase pour une personne connectée (ou anonyme)
const commeQui = async (role, uid, sql) => {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ""]);
  try { return await db.query(sql); } finally { await db.exec("reset role"); }
};
const refuse = async (promesse, motif) => {
  await assert.rejects(promesse, /permission denied|violates row-level security/, motif);
};

await test("profils : chacun ne lit que sa propre ligne (prénom, rôle)", async () => {
  await db.query("insert into auth.users(id) values ($1), ($2)", [LEA, ADMIN]);
  await db.query("insert into profils(id, prenom, role) values ($1, 'Léa', 'serveur'), ($2, 'Sam', 'admin')", [LEA, ADMIN]);
  const r = await commeQui("authenticated", LEA, "select prenom, role, restaurant_id from profils");
  assert.deepEqual(r.rows, [{ prenom: "Léa", role: "serveur", restaurant_id: "principal" }]);
  const tous = await commeQui("authenticated", LEA, `select count(*)::int as n from profils where id = '${ADMIN}'`);
  assert.equal(tous.rows[0].n, 0, "la ligne de l'admin est invisible pour Léa");
});

await test("attaque : se donner le rôle admin, créer un profil, lire sans être connecté", async () => {
  await refuse(commeQui("authenticated", LEA, "update profils set role = 'admin'"), "modifier son rôle");
  await refuse(commeQui("authenticated", LEA, `insert into profils(id, prenom, role) values ('${LEA}', 'X', 'admin')`), "créer un profil");
  await refuse(commeQui("authenticated", LEA, "delete from profils"), "supprimer des profils");
  await refuse(commeQui("anon", "", "select * from profils"), "lire sans être connecté");
  await refuse(commeQui("anon", LEA, "select * from profils"), "clé publique seule, même avec un identifiant");
  await refuse(commeQui("authenticated", LEA, "select * from restaurants"), "les tables du carnet restent fermées");
  await assert.rejects(db.query("insert into profils(id, prenom, role) values ($1, 'Léa', 'directeur')", [ADMIN]), /check/, "rôle inconnu refusé");
  const role = await un("select role from profils where id = $1", [LEA]);
  assert.equal(role.role, "serveur", "rien n'a changé");
});

await test("profils : supprimer le compte efface le profil (RGPD)", async () => {
  await db.query("delete from auth.users where id = $1", [LEA]);
  const n = await un("select count(*)::int as n from profils where id = $1", [LEA]);
  assert.equal(n.n, 0);
});

await test("serveur Vercel (service_role, sans droit automatique) : lit, écrit et ouvre un service", async () => {
  await db.exec("set role service_role");
  try {
    const r = (await un("select carnet_lire('principal') as r")).r;
    const w = (await un(
      "select carnet_appliquer($1, $2, $3, $4, '[]'::jsonb, $5, 'service-role-essai-1', 'tel-a') as r",
      [r.service, r.version, JSON.stringify(r.etat), JSON.stringify([{ type: "essai" }]), JSON.stringify([{ priorite: 3, categorie: "essai", texte: "ok" }])],
    )).r;
    assert.equal(w.statut, "ok", "écriture acceptée avec les seuls droits donnés par la migration");
    assert.ok((await un("select carnet_nouveau_service('principal') as r")).r.service, "nouveau service ouvert (avec nettoyage)");
    await assert.rejects(db.query("select * from profils"), /permission denied/, "le serveur Vercel n'a pas besoin des profils : il n'y touche pas");
  } finally {
    await db.exec("reset role");
  }
});

await test("demandes d'essai : le serveur Vercel peut seulement ajouter ; les clés publiques ne voient rien", async () => {
  await db.exec("set role service_role");
  try {
    await db.query(`insert into demandes_essai (restaurant, nom, email, telephone, ville, couverts, message, accord)
                    values ('Chez Zoé', 'Zoé', 'zoe@resto.fr', '+33 6 12 34 56 78', 'Lyon', '50-100', 'Bonjour', true)`);
    await assert.rejects(db.query("select * from demandes_essai"), /permission denied/, "il ne relit pas les demandes");
    await assert.rejects(db.query("update demandes_essai set traitee = true"), /permission denied/, "ni ne les modifie");
    await assert.rejects(db.query("delete from demandes_essai"), /permission denied/, "ni ne les efface");
    await assert.rejects(db.query("insert into demandes_essai (restaurant, nom, email, accord, traitee) values ('Chez Zoé', 'Zoé', 'zoe@resto.fr', true, true)"),
      /permission denied/, "ni ne coche « traitée »");
    await assert.rejects(db.query("insert into demandes_essai (restaurant, nom, email, accord, cree_a) values ('Chez Zoé', 'Zoé', 'zoe@resto.fr', true, now() - interval '1 year')"),
      /permission denied/, "ni n'antidate une demande");
  } finally {
    await db.exec("reset role");
  }
  await refuse(commeQui("anon", "", "insert into demandes_essai (restaurant, nom, email, accord) values ('Spam', 'Spam', 'spam@spam.fr', true)"), "écrire avec la clé publique");
  await refuse(commeQui("anon", "", "select * from demandes_essai"), "lire avec la clé publique");
  await refuse(commeQui("authenticated", LEA, "select * from demandes_essai"), "lire avec un compte de l'équipe");
  const r = await un("select count(*)::int as n, bool_and(not traitee) as neuves, max(cree_a) > now() - interval '1 minute' as datee from demandes_essai");
  assert.deepEqual(r, { n: 1, neuves: true, datee: true }, "une demande, datée par la base, pas encore traitée");
});

await test("demandes d'essai : la base refuse aussi ce que contact.js refuse", async () => {
  const essai = (valeurs) => db.query(
    "insert into demandes_essai (restaurant, nom, email, telephone, couverts, message, accord) values ($1, $2, $3, $4, $5, $6, $7)",
    [valeurs.restaurant ?? "Chez Zoé", valeurs.nom ?? "Zoé", valeurs.email ?? "zoe@resto.fr", valeurs.telephone ?? null,
      valeurs.couverts ?? null, valeurs.message ?? null, valeurs.accord ?? true]);
  for (const [piege, nom] of [
    [{ accord: false }, "sans accord"], [{ email: "pas-un-email" }, "e-mail"], [{ email: "a b@resto.fr" }, "e-mail avec espace"],
    [{ couverts: "mille" }, "couverts hors liste"], [{ restaurant: "A" }, "nom de restaurant trop court"],
    [{ nom: "x".repeat(81) }, "nom trop long"], [{ message: "x".repeat(1001) }, "message trop long"], [{ telephone: "<script>" }, "téléphone"],
  ]) await assert.rejects(essai(piege), /check constraint|violates/, nom);
  const n = await un("select count(*)::int as n from demandes_essai");
  assert.equal(n.n, 1, "aucune demande piégée enregistrée");
});

console.log(`\n${ok} tests SQL réussis`);
