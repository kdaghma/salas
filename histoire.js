// Le récit de la page d'accueil (login.html) : chapitres, jalons du service, caméra, trajets,
// et étiquettes.
//
// Ce fichier ne touche ni au DOM ni à Three.js : tout est calculé à partir d'un seul nombre, la
// progression p (0 → 1), qui vient du défilement de la page ou de la démo. scene3d.js dessine,
// hud.js raconte, login.js relie les deux ; c'est ici que le scénario est écrit, et il se teste
// sans navigateur (tests/test.mjs). Voir docs/INTERFACE.md.

export const limiter = (x, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));
export const lisser = (t) => { const x = limiter(t); return x * x * (3 - 2 * x); };
export const melange = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------
// Chapitres : trois tiers égaux de la progression
// ---------------------------------------------------------------------------

export const NB_CHAPITRES = 3;

// Chapitre en cours (0, 1 ou 2) et avancement dans ce chapitre (q, de 0 à 1)
export function chapitreDe(p) {
  const x = limiter(p);
  const index = Math.min(NB_CHAPITRES - 1, Math.floor(x * NB_CHAPITRES));
  return { index, q: limiter(x * NB_CHAPITRES - index) };
}

// Jalons : à quelle progression chaque moment du service a lieu. Les étiquettes de la scène
// (ci-dessous) et le journal du HUD (hud.js) s'appuient sur les mêmes valeurs : ils restent d'accord.
export const JALONS = Object.freeze({
  ecoute: 0,         // le serveur entre dans la salle et va vers la table 12
  arrive: 0.06,      // il est à la table : le client commande
  voix: 0.08,        // il dicte la commande dans son casque
  ordre: 0.15,       // commande reçue, allergie à confirmer
  envoye: 0.21,      // allergie confirmée, bons envoyés au bar et en cuisine
  enCours: 0.36,     // le bar et la cuisine préparent
  barPret: 0.47,     // les boissons sont prêtes
  cuisinePret: 0.55, // le plat est prêt
  alerte: 0.68,      // « 12, prête en cuisine » dans l'oreillette du serveur
  plateau: 0.76,     // le serveur prend le plateau et part
  servi: 0.94,       // le plateau arrive à la table
});

// ---------------------------------------------------------------------------
// Le monde : la salle vue de dessus (unités arbitraires, x vers la droite, z vers l'avant)
// ---------------------------------------------------------------------------

const TRONC = -2.9; // z du couloir principal qui relie le bar, la cuisine et les tables

export const MONDE = Object.freeze({
  demiLargeur: 10.5,
  demiProfondeur: 7.2,
  rayonTable: 0.62,
  tronc: TRONC,
  tables: Object.freeze([
    Object.freeze({ id: "03", x: -4.2, z: 4.6 }),
    Object.freeze({ id: "07", x: -6.8, z: 1.4 }),
    Object.freeze({ id: "09", x: 4.0, z: 2.4 }),
    Object.freeze({ id: "12", x: 0.4, z: 0.4 }),
    Object.freeze({ id: "14", x: 7.4, z: 4.8 }),
  ]),
  // passe : le point devant le comptoir où l'on récupère les commandes
  bar: Object.freeze({ x: -6.2, z: -5.6, largeur: 6.6, profondeur: 1.4, hauteur: 1.0, passe: Object.freeze([-3.4, -4.3]) }),
  cuisine: Object.freeze({ x: 3.6, z: -5.6, largeur: 10, profondeur: 1.6, hauteur: 1.1, passe: Object.freeze([-0.8, -4.3]) }),
});

// Ce que la caméra doit voir en entier au départ (la salle et un peu d'air autour)
export const CADRAGE = Object.freeze({ largeur: 22.5, profondeur: 11 });

export const table12 = MONDE.tables.find((t) => t.id === "12");

// ---------------------------------------------------------------------------
// Trajets : lignes brisées [x, z]
// ---------------------------------------------------------------------------

// Arrondit les angles (découpe de coins, Chaikin) : un trajet de serveur ne fait pas d'angle droit
export function arrondir(points, passes = 3) {
  let p = points.map((q) => [q[0], q[1]]);
  for (let n = 0; n < passes; n++) {
    const suite = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      suite.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz]);
    }
    suite.push(p[p.length - 1]);
    p = suite;
  }
  return p;
}

export function longueur(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return total;
}

// Point situé à la fraction u (0 → 1) de la longueur du trajet
export function suivre(points, u) {
  const cible = limiter(u) * longueur(points);
  let fait = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const pas = Math.hypot(bx - ax, bz - az);
    if (fait + pas >= cible && pas > 0) {
      const t = (cible - fait) / pas;
      return [ax + (bx - ax) * t, az + (bz - az) * t];
    }
    fait += pas;
  }
  return [...points[points.length - 1]];
}

const [BX, BZ] = MONDE.bar.passe;
const [KX, KZ] = MONDE.cuisine.passe;
const bordT12 = [table12.x, table12.z - MONDE.rayonTable - 0.2];
// Le serveur entre par le bas de la salle, va à la table 12 (son poste pendant que la commande part), puis
// fait un seul trajet : le bar, la passe, retour à la table avec le plateau
const ENTREE = [-1.6, 5.6];
const POSTE = [-0.95, 0.65]; // debout à côté de la table 12, face aux clients
const sens = (points) => [...points].reverse();

// Le réseau qui relie le bar, la cuisine et chaque table : un couloir principal et des branches
export const RESEAU = Object.freeze({
  tronc: [[MONDE.tables[1].x, TRONC], [MONDE.tables[4].x, TRONC]],
  alimentations: [[[BX, BZ], [BX, TRONC]], [[KX, KZ], [KX, TRONC]]],
  branches: MONDE.tables.map((t) => [[t.x, TRONC], [t.x, t.z - MONDE.rayonTable - 0.2]]),
});

export const ROUTES = Object.freeze({
  // La commande part de la table vers la cuisine et vers le bar
  versCuisine: [bordT12, [table12.x, TRONC], [KX, TRONC], [KX, KZ]],
  versBar: [bordT12, [table12.x, TRONC], [BX, TRONC], [BX, BZ]],
  // Le « prêt » revient vers la table
  depuisCuisine: sens([bordT12, [table12.x, TRONC], [KX, TRONC], [KX, KZ]]),
  depuisBar: sens([bordT12, [table12.x, TRONC], [BX, TRONC], [BX, BZ]]),
  // Le trajet du serveur : le bar, la passe, puis la table, en un seul passage
  arrivee: [ENTREE, POSTE],
  serveur: arrondir([POSTE, [BX, BZ], [KX, KZ], [-0.4, -2.6], [0.2, -1.4], bordT12]),
  // Sans coordination : le bar, la table, le bar, la cuisine, la table (écartés pour rester lisibles)
  ancien: [[BX, BZ], [BX, -3.4], [0.8, -3.4], [0.8, bordT12[1]], [0.8, -3.2], [-3.2, -3.2], [-3.2, BZ],
    [KX - 0.2, KZ], [KX - 0.2, -3.0], [0.0, -3.0], [0.0, bordT12[1]]],
});

// Fraction du trajet à laquelle le serveur arrive au bar et prend le plateau (avant, il ne porte rien) :
// le point du trajet arrondi le plus proche de la passe du bar
export const PRISE = (() => {
  const r = ROUTES.serveur;
  let indice = 0;
  r.forEach(([x, z], i) => { if (Math.hypot(x - BX, z - BZ) < Math.hypot(r[indice][0] - BX, r[indice][1] - BZ)) indice = i; });
  return longueur(r.slice(0, indice + 1)) / longueur(r);
})();

// Le serveur : où il est, et ce qu'il fait. Il marche jusqu'à la table (0 → arrive), y reste pendant la
// commande, puis part chercher le plateau quand l'alerte l'appelle.
export function serveur(p) {
  const x = limiter(p);
  const u = lisser((x - JALONS.plateau) / (JALONS.servi - JALONS.plateau));
  let pos;
  if (x < JALONS.plateau) {
    const m = lisser(x / JALONS.arrive);
    pos = [melange(ENTREE[0], POSTE[0], m), melange(ENTREE[1], POSTE[1], m)];
  } else {
    pos = suivre(ROUTES.serveur, u);
  }
  return {
    x: pos[0], z: pos[1], u,
    marche: x < JALONS.arrive,                          // il rejoint la table
    parle: x >= JALONS.voix && x < JALONS.ordre,        // il dicte la commande dans son casque
    alerte: x >= JALONS.alerte && x < JALONS.plateau,
    enRoute: x >= JALONS.plateau && x < JALONS.servi,
    porte: x >= JALONS.plateau && u >= PRISE,
  };
}

// ---------------------------------------------------------------------------
// Étiquettes flottantes : le texte affiché au-dessus de la table 12, du bar et de la cuisine
// ---------------------------------------------------------------------------

// [progression de départ, texte, ton] ; un texte null efface l'étiquette.
// Tons : neutre (en attente), actif (bleu : en cours ou prêt), alerte (orange : à confirmer), valide (vert : terminé).
const SEQUENCES = Object.freeze({
  t12: [
    [JALONS.ecoute, "Serveur A · vers la table 12", "neutre"],
    [JALONS.arrive, "Table 12 · prise de commande", "neutre"],
    [JALONS.voix, "Table 12 · commande vocale", "actif"],
    [JALONS.ordre, "Table 12 · allergie à confirmer", "alerte"],
    [JALONS.envoye, "Table 12 · commande envoyée", "actif"],
    [JALONS.enCours, "Table 12 · en préparation", "neutre"],
    [JALONS.cuisinePret, "Table 12 · plat prêt", "actif"],
    [JALONS.plateau, "Table 12 · plateau en route", "neutre"],
    [JALONS.servi, "Table 12 · servie", "valide"],
  ],
  bar: [
    [JALONS.enCours, "Bar · 2 boissons", "neutre"],
    [JALONS.barPret, "Bar · prêt", "actif"],
    [JALONS.plateau, null, "neutre"],
  ],
  cuisine: [
    [JALONS.enCours, "Cuisine · 2 entrecôtes", "neutre"],
    [JALONS.cuisinePret, "Passe · prêt", "actif"],
    [JALONS.plateau + 0.04, null, "neutre"],
  ],
  // L'image du chapitre 3 : le trajet d'avant, et celui d'aujourd'hui
  sans: [[0.58, "Sans Salas", "neutre"], [0.84, null, "neutre"]],
  avec: [[JALONS.alerte, "Avec Salas", "actif"], [JALONS.servi, null, "actif"]],
});

export function etiquettes(p) {
  const x = limiter(p);
  const sortie = {};
  for (const cle of Object.keys(SEQUENCES)) {
    let courant = null;
    for (const [debut, texte, ton] of SEQUENCES[cle]) if (x >= debut) courant = texte === null ? null : { texte, ton };
    sortie[cle] = courant;
  }
  return sortie;
}

// ---------------------------------------------------------------------------
// Caméra : sept poses également espacées, reliées par une courbe douce (Catmull-Rom)
// ---------------------------------------------------------------------------

// distance : 1 = toute la salle tient dans la fenêtre 3D ; plus petit = plus près
export const CLES_CAMERA = Object.freeze([
  { cible: [0.0, 0, 0.3], azimut: -14, elevation: 54, distance: 1.0 },     // 0     : vue d'ensemble
  { cible: [-0.4, 0, -0.9], azimut: -8, elevation: 48, distance: 0.72 },   // 1/6   : la table 12 parle
  { cible: [-1.0, 0.2, -2.2], azimut: 2, elevation: 42, distance: 0.68 },  // 2/6   : vers le bar et la cuisine
  { cible: [-0.8, 0.3, -3.0], azimut: 10, elevation: 38, distance: 0.7 },  // 3/6   : la passe (bar et cuisine)
  { cible: [-1.2, 0.2, -2.6], azimut: 6, elevation: 42, distance: 0.58 },  // 4/6   : l'alerte du serveur
  { cible: [-0.4, 0, -1.6], azimut: 0, elevation: 50, distance: 0.62 },    // 5/6   : le serveur en route
  { cible: [0.3, 0, 0.0], azimut: -8, elevation: 56, distance: 0.86 },     // 1     : servi, vue large
]);

const catmull = (p0, p1, p2, p3, t) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

export function poseCamera(p) {
  const n = CLES_CAMERA.length - 1;
  const t = limiter(p) * n;
  const i = Math.min(n - 1, Math.floor(t));
  const f = t - i;
  const k = (j) => CLES_CAMERA[Math.max(0, Math.min(n, j))];
  const mix = (lire) => catmull(lire(k(i - 1)), lire(k(i)), lire(k(i + 1)), lire(k(i + 2)), f);
  return {
    cible: [mix((c) => c.cible[0]), mix((c) => c.cible[1]), mix((c) => c.cible[2])],
    azimut: mix((c) => c.azimut),
    elevation: mix((c) => c.elevation),
    distance: mix((c) => c.distance),
  };
}
