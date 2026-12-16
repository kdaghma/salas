// La maquette 3D de la page d'accueil (Three.js) : un plan de salle sur fond noir avec le bar, la
// cuisine, cinq tables, un réseau de lignes qui les relie, des flux lumineux, un serveur avec un
// casque qui va prendre la commande à la table 12 puis apporte le plateau, et des étiquettes d'état.
//
// Ce fichier ne fait que DESSINER : quoi montrer à chaque instant vient de histoire.js (une seule
// progression p, tirée du défilement ou de la démo). Il est chargé à la demande par login.js
// (import dynamique), après la vérification de la session : une personne déjà connectée ne le
// télécharge jamais. Three.js est publié avec le site (aucun CDN : la CSP n'autorise que le site).
//
// Aucun style n'est posé sur la page : le canevas est dimensionné par login.css, les étiquettes
// sont dessinées dans des textures. Si WebGL manque, creerScene() échoue et la page se passe de 3D.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, FogExp2, AmbientLight, DirectionalLight, Group, Mesh,
  BoxGeometry, CylinderGeometry, TorusGeometry, RingGeometry, PlaneGeometry, SphereGeometry, BufferGeometry,
  Float32BufferAttribute, BufferAttribute, EdgesGeometry, LineSegments, Line, LineLoop, LineBasicMaterial, LineDashedMaterial,
  MeshStandardMaterial, MeshBasicMaterial, Points, PointsMaterial, Sprite, SpriteMaterial, CanvasTexture,
  SRGBColorSpace, AdditiveBlending, DoubleSide, InstancedMesh, Object3D, Vector3, TubeGeometry, CatmullRomCurve3, MathUtils,
} from "three";
import {
  MONDE, RESEAU, ROUTES, JALONS, CADRAGE, limiter, lisser, suivre, longueur, poseCamera, etiquettes, serveur,
} from "./histoire.js";

const BLEU = 0x2997ff;
const VERT = 0x30d158;
const BLANC = 0xf5f5f7;
const FOND = 0x000000;
const POLICE = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
const FOV = 32;
const ECH_TEXTE = 2; // les étiquettes sont dessinées en double résolution : nettes sur écran Retina

// ---------------------------------------------------------------------------
// Étiquettes : du texte dessiné dans un canevas, posé sur un sprite qui regarde toujours la caméra
// ---------------------------------------------------------------------------

function rectArrondi(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Dessine une étiquette. Tons : actif (pastille bleue pleine), neutre (verre sombre), alerte (orange),
// valide (vert), discret (simple texte, pour les numéros de table et les noms de zone)
const POINTS = { neutre: "#98989d", alerte: "#ff9f0a", valide: "#30d158" };
const BORDS = { neutre: "rgba(255,255,255,0.22)", alerte: "#ff9f0a", valide: "rgba(48,209,88,0.7)" };
function dessinerEtiquette(texte, ton, px) {
  const cv = document.createElement("canvas");
  let c = cv.getContext("2d");
  const discret = ton === "discret";
  const police = `${discret ? 500 : 600} ${px * ECH_TEXTE}px ${POLICE}`;
  c.font = police;
  const padX = (discret ? 3 : 11) * ECH_TEXTE;
  const padY = (discret ? 2 : 7) * ECH_TEXTE;
  const point = Object.hasOwn(POINTS, ton) ? 12 * ECH_TEXTE : 0;
  const w = Math.ceil(c.measureText(texte).width + padX * 2 + point);
  const h = Math.ceil(px * ECH_TEXTE + padY * 2);
  cv.width = w;
  cv.height = h;
  c = cv.getContext("2d");
  c.font = police;
  c.textBaseline = "middle";
  if (!discret) {
    rectArrondi(c, 1, 1, w - 2, h - 2, (h - 2) / 2);
    c.fillStyle = ton === "actif" ? "#0071e3" : "rgba(29,29,31,0.9)";
    c.fill();
    if (Object.hasOwn(BORDS, ton)) { c.lineWidth = ECH_TEXTE; c.strokeStyle = BORDS[ton]; c.stroke(); }
  }
  if (point) { c.beginPath(); c.arc(padX + 3 * ECH_TEXTE, h / 2, 3 * ECH_TEXTE, 0, Math.PI * 2); c.fillStyle = POINTS[ton]; c.fill(); }
  c.fillStyle = discret ? "rgba(245,245,247,0.62)" : "#ffffff";
  c.fillText(texte, padX + point, h / 2 + ECH_TEXTE * 0.5);
  return { cv, largeur: w / ECH_TEXTE, hauteur: h / ECH_TEXTE };
}

// Un sprite dont le texte peut changer ; il garde la même taille à l'écran quelle que soit la distance
function creerEtiquette(scene, [x, y, z], px) {
  const materiau = new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
  const sprite = new Sprite(materiau);
  sprite.center.set(0.5, 0);
  sprite.position.set(x, y, z);
  sprite.renderOrder = 10;
  sprite.visible = false;
  scene.add(sprite);
  // voulue : le récit demande cette étiquette ; visible peut être retiré si elle en recouvre une autre
  const e = { sprite, largeur: 1, hauteur: 1, cle: "", voulue: false };
  e.regler = (contenu) => {
    e.voulue = Boolean(contenu);
    if (!contenu) { sprite.visible = false; e.cle = ""; return; }
    const cle = `${contenu.ton}|${contenu.texte}`;
    if (cle !== e.cle) {
      e.cle = cle;
      const d = dessinerEtiquette(contenu.texte, contenu.ton, px);
      const texture = new CanvasTexture(d.cv);
      texture.colorSpace = SRGBColorSpace;
      texture.generateMipmaps = false;
      materiau.map?.dispose();
      materiau.map = texture;
      materiau.needsUpdate = true;
      e.largeur = d.largeur;
      e.hauteur = d.hauteur;
    }
    sprite.visible = true;
  };
  return e;
}

// Tige verticale entre le sol et une étiquette
function tige(scene, x, z, haut, opacite = 0.28) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([x, 0.05, z, x, haut, z], 3));
  const l = new LineSegments(g, new LineBasicMaterial({ color: BLANC, transparent: true, opacity: opacite, depthWrite: false }));
  scene.add(l);
  return l;
}

// Petit disque flou : sert de « lumière » aux flux et aux poussières
function textureDisque() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d");
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const sol = ([x, z], y = 0.03) => [x, y, z];

// Segments d'un ensemble de lignes brisées, pour les dessiner en un seul objet
function segmentsDe(lignes, y) {
  const pos = [];
  for (const l of lignes) for (let i = 1; i < l.length; i++) pos.push(...sol(l[i - 1], y), ...sol(l[i], y));
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  return g;
}

// ---------------------------------------------------------------------------
// La scène
// ---------------------------------------------------------------------------

// canvas : le canevas de la page ; fenetre : l'élément qui marque où la maquette doit apparaître
// (la caméra centre la salle sur lui, voir ajusterVue) ; animer : false = pas de mouvement continu.
export async function creerScene(canvas, { fenetre = null, animer = true, tactile = false, surPerte = () => {} } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: !tactile, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  // Les étiquettes utilisent la police du site : on l'attend (au plus 1,5 s) avant de les dessiner
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`600 12px ${POLICE}`), document.fonts.load(`500 12px ${POLICE}`)]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch { /* police absente : repli sur la police du système */ }

  const scene = new Scene();
  scene.background = new Color(FOND);
  scene.fog = new FogExp2(FOND, 0.0125);
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 220);

  // Lumières : une lumière douce et une directionnelle pour donner du volume aux comptoirs
  scene.add(new AmbientLight(0xffffff, 1.1));
  const soleil = new DirectionalLight(0xffffff, 2.4);
  soleil.position.set(-8, 14, 9);
  scene.add(soleil);

  const { demiLargeur: L, demiProfondeur: P } = MONDE;
  const disque = textureDisque();
  const elements = new Group();
  scene.add(elements);

  // ---- Sol, grille, murs ----
  const planSol = new Mesh(new PlaneGeometry(L * 2 + 1, P * 2 + 1), new MeshBasicMaterial({ color: 0x0a0a0c }));
  planSol.rotation.x = -Math.PI / 2;
  elements.add(planSol);

  const grille = [];
  for (let x = -Math.floor(L); x <= Math.floor(L); x++) grille.push([[x, -P], [x, P]]);
  for (let z = -Math.floor(P); z <= Math.floor(P); z++) grille.push([[-L, z], [L, z]]);
  elements.add(new LineSegments(segmentsDe(grille, 0.01), new LineBasicMaterial({ color: BLANC, transparent: true, opacity: 0.05, depthWrite: false })));

  const mur = (marge, opacite) => {
    const g = new BufferGeometry();
    const a = L - marge, b = P - marge;
    g.setAttribute("position", new Float32BufferAttribute([-a, 0.02, -b, a, 0.02, -b, a, 0.02, b, -a, 0.02, b], 3));
    return new LineLoop(g, new LineBasicMaterial({ color: BLANC, transparent: true, opacity: opacite, depthWrite: false }));
  };
  elements.add(mur(0, 0.5), mur(0.45, 0.12));

  // ---- Comptoirs : le bar et la cuisine ----
  const matiereComptoir = new MeshStandardMaterial({ color: 0x151517, roughness: 0.85, metalness: 0.05 });
  const traitFin = new LineBasicMaterial({ color: BLANC, transparent: true, opacity: 0.5, depthWrite: false });
  for (const c of [MONDE.bar, MONDE.cuisine]) {
    const boite = new BoxGeometry(c.largeur, c.hauteur, c.profondeur);
    const m = new Mesh(boite, matiereComptoir);
    m.position.set(c.x, c.hauteur / 2, c.z);
    const aretes = new LineSegments(new EdgesGeometry(boite), traitFin);
    aretes.position.copy(m.position);
    elements.add(m, aretes);
    // La passe : le bord éclairé par où sortent les commandes
    const avant = c.z + c.profondeur / 2 + 0.02;
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([c.x - c.largeur / 2 + 0.15, c.hauteur + 0.02, avant, c.x + c.largeur / 2 - 0.15, c.hauteur + 0.02, avant], 3));
    elements.add(new LineSegments(g, new LineBasicMaterial({ color: BLEU, transparent: true, opacity: 0.9, depthWrite: false })));
  }
  // Les deux points où l'on récupère les commandes
  const noeuds = [MONDE.bar.passe, MONDE.cuisine.passe].map(([x, z]) => {
    const m = new Mesh(new RingGeometry(0.28, 0.34, 40), new MeshBasicMaterial({ color: BLANC, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.04, z);
    elements.add(m);
    return m;
  });

  // ---- Tables et chaises ----
  const anneauxTables = new Map();
  const matiereTable = new MeshStandardMaterial({ color: 0x161618, roughness: 0.8, metalness: 0.1 });
  const chaises = new InstancedMesh(new CylinderGeometry(0.17, 0.17, 0.1, 16), new MeshStandardMaterial({ color: 0x1f1f22, roughness: 0.9 }), MONDE.tables.length * 4);
  const aide = new Object3D();
  let n = 0;
  for (const t of MONDE.tables) {
    const dessus = new CylinderGeometry(MONDE.rayonTable, MONDE.rayonTable, 0.14, 40);
    const m = new Mesh(dessus, matiereTable);
    m.position.set(t.x, 0.12, t.z);
    const bord = new LineSegments(new EdgesGeometry(dessus, 20), new LineBasicMaterial({ color: BLANC, transparent: true, opacity: 0.4, depthWrite: false }));
    bord.position.copy(m.position);
    const anneau = new Mesh(new RingGeometry(MONDE.rayonTable + 0.2, MONDE.rayonTable + 0.24, 64), new MeshBasicMaterial({ color: BLANC, transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false }));
    anneau.rotation.x = -Math.PI / 2;
    anneau.position.set(t.x, 0.03, t.z);
    elements.add(m, bord, anneau);
    anneauxTables.set(t.id, anneau);
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) * (Math.PI / 2);
      aide.position.set(t.x + Math.cos(a) * 1.18, 0.07, t.z + Math.sin(a) * 1.18);
      aide.updateMatrix();
      chaises.setMatrixAt(n++, aide.matrix);
    }
  }
  elements.add(chaises);

  // ---- Réseau : le bar, la cuisine et chaque table sont reliés ----
  const lignesReseau = [RESEAU.tronc, ...RESEAU.alimentations, ...RESEAU.branches];
  elements.add(new LineSegments(segmentsDe(lignesReseau, 0.035), new LineBasicMaterial({ color: BLANC, transparent: true, opacity: 0.28, depthWrite: false })));

  // ---- Ondes de voix autour du serveur pendant qu'il dicte sa commande ----
  const t12 = MONDE.tables.find((t) => t.id === "12");
  const ondes = [0, 1, 2].map(() => {
    const m = new Mesh(new RingGeometry(0.97, 1, 72), new MeshBasicMaterial({ color: BLEU, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false, blending: AdditiveBlending }));
    m.rotation.x = -Math.PI / 2;
    elements.add(m);
    return m;
  });

  // ---- Le trajet du serveur : l'ancien (pointillés gris), puis le nouveau (bleu, qui se trace) ----
  const ancien = new Line(
    (() => { const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(ROUTES.ancien.flatMap((q) => sol(q, 0.06)), 3)); return g; })(),
    new LineDashedMaterial({ color: 0x9aa0aa, dashSize: 0.28, gapSize: 0.22, transparent: true, opacity: 0, depthWrite: false }),
  );
  ancien.computeLineDistances();
  elements.add(ancien);

  const cheminServeur = ROUTES.serveur.map(([x, z]) => ({ x, y: 0.08, z }));
  const courbe = new CatmullRomCurve3(cheminServeur.map((q) => new Vector3(q.x, q.y, q.z)), false, "catmullrom", 0);
  const tube = new Mesh(new TubeGeometry(courbe, 160, 0.045, 6, false), new MeshBasicMaterial({ color: BLEU, transparent: true, opacity: 0.95, depthWrite: false }));
  const indexTotal = tube.geometry.index.count;
  tube.geometry.setDrawRange(0, 0);
  elements.add(tube);
  const apercu = new Line(
    (() => { const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(ROUTES.serveur.flatMap((q) => sol(q, 0.07)), 3)); return g; })(),
    new LineBasicMaterial({ color: BLEU, transparent: true, opacity: 0, depthWrite: false }),
  );
  elements.add(apercu);

  // ---- Le serveur : une silhouette simple, un plateau qui apparaît quand il le prend ----
  const silhouette = new Group();
  const matiereServeur = new MeshStandardMaterial({ color: BLANC, roughness: 0.5, emissive: 0x4a4a4e, emissiveIntensity: 0.6 });
  const corps = new Mesh(new CylinderGeometry(0.17, 0.21, 0.62, 20), matiereServeur);
  const tete = new Mesh(new SphereGeometry(0.15, 20, 16), matiereServeur);
  tete.position.y = 0.46;
  const plateau = new Mesh(new CylinderGeometry(0.36, 0.36, 0.035, 32), new MeshStandardMaterial({ color: BLEU, emissive: BLEU, emissiveIntensity: 0.5, roughness: 0.4 }));
  plateau.position.set(0, 0.22, 0.32);
  // Le casque : serre-tête, deux écouteurs et un micro, en bleu pour qu'on le voie
  const matiereCasque = new MeshStandardMaterial({ color: BLEU, emissive: BLEU, emissiveIntensity: 0.7, roughness: 0.4 });
  const serreTete = new Mesh(new TorusGeometry(0.165, 0.02, 8, 24, Math.PI), matiereCasque);
  serreTete.position.y = 0.46;
  const ecouteurs = [-0.165, 0.165].map((x) => { const e = new Mesh(new CylinderGeometry(0.06, 0.06, 0.05, 14), matiereCasque); e.rotation.z = Math.PI / 2; e.position.set(x, 0.46, 0); return e; });
  const micro = new Mesh(new SphereGeometry(0.03, 10, 8), matiereCasque);
  micro.position.set(0.1, 0.4, 0.14);
  silhouette.add(corps, tete, plateau, serreTete, ...ecouteurs, micro);
  const halo = new Mesh(new RingGeometry(0.42, 0.47, 48), new MeshBasicMaterial({ color: BLEU, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false, blending: AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.27;
  silhouette.add(halo);
  elements.add(silhouette);

  // Deux collègues qui vont et viennent le long des branches : la salle est vivante
  const collegues = [MONDE.tables[1], MONDE.tables[2]].map((t, i) => {
    const m = new Mesh(new CylinderGeometry(0.13, 0.16, 0.5, 16), new MeshStandardMaterial({ color: BLANC, roughness: 0.6, transparent: true, opacity: 0.45 }));
    elements.add(m);
    return { m, x: t.x, z0: MONDE.tronc + 0.4, z1: t.z - 1.3, vitesse: 0.16 + i * 0.07, phase: i * 2 };
  });

  // ---- Flux lumineux : de petites comètes qui parcourent les lignes ----
  const TRAINEE = 6;
  const fluxDefs = [
    { route: ROUTES.versCuisine, vitesse: 3.2, couleur: new Color(BLEU), fenetre: [0.17, 0.34], decalage: 0 },
    { route: ROUTES.versBar, vitesse: 3.6, couleur: new Color(BLEU), fenetre: [0.17, 0.34], decalage: 0.4 },
    { route: ROUTES.depuisBar, vitesse: 3.4, couleur: new Color(VERT), fenetre: [JALONS.barPret, 0.64], decalage: 0.1 },
    { route: ROUTES.depuisCuisine, vitesse: 3.2, couleur: new Color(VERT), fenetre: [JALONS.cuisinePret, 0.7], decalage: 0.6 },
    { route: RESEAU.tronc, vitesse: 1.7, couleur: new Color(BLANC), fenetre: null, decalage: 0.2, force: 0.5 },
    { route: [...RESEAU.tronc].reverse(), vitesse: 1.2, couleur: new Color(BLANC), fenetre: null, decalage: 0.7, force: 0.4 },
    { route: RESEAU.branches[2], vitesse: 1.0, couleur: new Color(BLANC), fenetre: null, decalage: 0.1, force: 0.45 },
    { route: RESEAU.branches[4], vitesse: 1.1, couleur: new Color(BLANC), fenetre: null, decalage: 0.5, force: 0.4 },
  ].map((f) => ({ ...f, longueur: longueur(f.route) }));
  const fluxPos = new Float32Array(fluxDefs.length * TRAINEE * 3);
  const fluxCol = new Float32Array(fluxDefs.length * TRAINEE * 3);
  const fluxGeo = new BufferGeometry();
  fluxGeo.setAttribute("position", new BufferAttribute(fluxPos, 3));
  fluxGeo.setAttribute("color", new BufferAttribute(fluxCol, 3));
  elements.add(new Points(fluxGeo, new PointsMaterial({ size: 9, sizeAttenuation: false, map: disque, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false })));

  // ---- Poussières en suspension ----
  const NB_POUSSIERES = tactile ? 140 : 260;
  const poussPos = new Float32Array(NB_POUSSIERES * 3);
  const poussVit = new Float32Array(NB_POUSSIERES);
  for (let i = 0; i < NB_POUSSIERES; i++) {
    poussPos.set([(Math.random() - 0.5) * 34, Math.random() * 9, (Math.random() - 0.5) * 24], i * 3);
    poussVit[i] = 0.08 + Math.random() * 0.16;
  }
  const poussGeo = new BufferGeometry();
  poussGeo.setAttribute("position", new BufferAttribute(poussPos, 3));
  elements.add(new Points(poussGeo, new PointsMaterial({ size: 3, sizeAttenuation: false, map: disque, color: BLANC, transparent: true, opacity: 0.3, depthWrite: false })));

  // ---- Étiquettes ----
  const px = tactile ? 11 : 12;
  const lib = (cle, pos, tailleTexte = px) => ({ cle, e: creerEtiquette(scene, pos, tailleTexte) });
  const bar = MONDE.bar, cuisine = MONDE.cuisine;
  const tags = {
    t12: lib("t12", [t12.x, 2.5, t12.z]),
    bar: lib("bar", [bar.x, 2.6, bar.z]),
    cuisine: lib("cuisine", [cuisine.x + 1, 2.6, cuisine.z]),
    sans: lib("sans", [2.3, 1.5, -2.5]),
    avec: lib("avec", [-4.6, 2.0, -2.4]),
  };
  tige(scene, t12.x, t12.z, 2.5);
  tige(scene, bar.x, bar.z, 2.6);
  tige(scene, cuisine.x + 1, cuisine.z, 2.6);

  // Textes fixes : le numéro de chaque table, le nom des zones, le serveur
  const fixes = [];
  for (const t of MONDE.tables) {
    const e = creerEtiquette(scene, [t.x, 0.34, t.z], px + 1);
    e.sprite.center.set(0.5, 0.5);
    e.regler({ texte: t.id, ton: "discret" });
    fixes.push(e);
  }
  for (const [texte, pos] of [["Bar", [bar.x, bar.hauteur + 0.3, bar.z]], ["Cuisine · passe", [cuisine.x, cuisine.hauteur + 0.3, cuisine.z]]]) {
    const e = creerEtiquette(scene, pos, px - 1);
    e.regler({ texte, ton: "discret" });
    fixes.push(e);
  }
  const etiquetteServeur = creerEtiquette(scene, [0, 1.15, 0], px - 1);
  etiquetteServeur.regler({ texte: "Serveur A", ton: "discret" });
  fixes.push(etiquetteServeur);
  // Ordre de priorité pour éviter les chevauchements : statuts du récit d'abord, puis les fixes
  // (dans l'ordre où ils ont été créés : tables, zones, serveur)
  for (const e of fixes) e.fixe = true;
  const parPriorite = [...Object.values(tags).map(({ e }) => e), ...fixes];

  // ---------------------------------------------------------------------------
  // Mise en page : la salle doit tenir dans la « fenêtre 3D » de la page
  // ---------------------------------------------------------------------------

  let fit = 30;
  let recul = 1; // > 1 sur une fenêtre en hauteur (téléphone) : la caméra s'éloigne
  let zone = { g: 0, d: 1e5, h: 0, b: 1e5 }; // la « fenêtre 3D » de la page, en pixels écran
  function ajusterVue() {
    const W = Math.max(1, canvas.clientWidth);
    const H = Math.max(1, canvas.clientHeight);
    renderer.setSize(W, H, false); // false : la taille CSS reste celle de login.css
    camera.aspect = W / H;
    const r = fenetre ? fenetre.getBoundingClientRect() : { left: 0, top: 0, width: W, height: H };
    const largeur = Math.max(80, r.width);
    const hauteur = Math.max(80, r.height);
    zone = { g: r.left, d: r.left + largeur, h: r.top, b: r.top + hauteur };
    const forme = largeur / hauteur;
    // Téléphone : la salle descend un peu pour laisser de la place aux étiquettes qui flottent au-dessus
    // du bar et de la cuisine, sans qu'elles passent sous le panneau de télémétrie
    const biais = largeur < 600 ? Math.min(12, hauteur * 0.07) : 0;
    // Le centre de la fenêtre 3D devient le centre de l'image
    camera.setViewOffset(W, H, -(r.left + largeur / 2 - W / 2), -(r.top + hauteur / 2 + biais - H / 2), W, H);
    const t = Math.tan(MathUtils.degToRad(FOV / 2));
    fit = (H / (2 * t)) * Math.max(CADRAGE.largeur / largeur, CADRAGE.profondeur / hauteur);
    recul = forme < 1.3 ? 1.22 : forme > 2 ? 1.3 : 1; // fenêtre haute ou très basse (téléphone) : on recule
    camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------
  // Mouvement
  // ---------------------------------------------------------------------------

  let pCible = 0;
  let p = 0;
  let temps = 0;
  let dernier = 0;
  let image = 0;
  let arrete = false;
  let auRepos = false; // recouverte par la suite de la page : plus aucune image dessinée (batterie)
  const pointeur = { x: 0, y: 0, lx: 0, ly: 0 };

  function surPointeur(ev) {
    pointeur.x = (ev.clientX / window.innerWidth - 0.5) * 2;
    pointeur.y = (ev.clientY / window.innerHeight - 0.5) * 2;
  }
  // Gyroscope (Android et ordinateurs portables) : léger effet de parallaxe. Sur iPhone, l'accès au
  // gyroscope demande une autorisation : on ne la réclame pas pour une page de connexion.
  function surGyro(ev) {
    if (ev.gamma == null || ev.beta == null) return;
    pointeur.x = limiter(ev.gamma / 30, -1, 1);
    pointeur.y = limiter((ev.beta - 50) / 30, -1, 1);
  }
  if (animer) {
    window.addEventListener("pointermove", surPointeur, { passive: true });
    if (tactile && "DeviceOrientationEvent" in window && typeof DeviceOrientationEvent.requestPermission !== "function") {
      window.addEventListener("deviceorientation", surGyro, { passive: true });
    }
  }

  // Deux étiquettes ne se recouvrent jamais (sur un téléphone la salle est petite) : on garde les
  // statuts du récit, puis les numéros de table, les noms de zone, et enfin le serveur.
  const pointProjete = new Vector3();
  function boiteEcran(e) {
    pointProjete.copy(e.sprite.position).project(camera);
    const x = (pointProjete.x * 0.5 + 0.5) * canvas.clientWidth;
    const y = (-pointProjete.y * 0.5 + 0.5) * canvas.clientHeight;
    const { x: ax, y: ay } = e.sprite.center; // point d'ancrage dans le sprite : (0.5, 0) = milieu du bas
    const gauche = x - ax * e.largeur;
    const haut = y - (1 - ay) * e.hauteur;
    const marge = 2;
    return { g: gauche - marge, d: gauche + e.largeur + marge, h: haut - marge, b: haut + e.hauteur + marge };
  }
  function eviterChevauchements() {
    const posees = [];
    for (const e of parPriorite) {
      if (!e.voulue) continue;
      e.ancre ??= { x: e.sprite.center.x, y: e.sprite.center.y };
      e.sprite.center.set(e.ancre.x, e.ancre.y);
      let b = boiteEcran(e);
      // Un statut du récit reste visible en entier : s'il sort de la fenêtre (téléphone, caméra
      // rapprochée), on le décale à l'écran, en déplaçant le point d'ancrage de son sprite.
      if (!e.fixe) {
        const gauche = Math.max(zone.g, 0) + 4, droite = Math.min(zone.d, canvas.clientWidth) - 4;
        const haut = Math.max(zone.h, 0) + 4, bas = Math.min(zone.b, canvas.clientHeight) - 4;
        const dx = b.d > droite ? droite - b.d : b.g < gauche ? gauche - b.g : 0;
        const dy = b.h < haut ? haut - b.h : b.b > bas ? bas - b.b : 0;
        if (dx || dy) {
          e.sprite.center.set(e.ancre.x - dx / e.largeur, e.ancre.y + dy / e.hauteur);
          b = boiteEcran(e);
        }
      }
      // Les textes fixes (tables, zones, serveur) ne sortent pas de la fenêtre : au-delà, ils passeraient
      // sous le panneau de télémétrie ou sur le titre
      const dedans = !e.fixe || (b.g >= zone.g - 4 && b.d <= zone.d + 4 && b.h >= zone.h - 4 && b.b <= zone.b + 4);
      const libre = dedans && posees.every((a) => b.d <= a.g || b.g >= a.d || b.b <= a.h || b.h >= a.b);
      e.sprite.visible = libre;
      if (libre) posees.push(b);
    }
  }

  function mettreAJourEtiquette(e) {
    if (!e.sprite.visible) return;
    const distance = camera.position.distanceTo(e.sprite.position);
    const parPixel = (2 * Math.tan(MathUtils.degToRad(FOV / 2)) * distance) / Math.max(1, canvas.clientHeight);
    e.sprite.scale.set(e.largeur * parPixel, e.hauteur * parPixel, 1);
  }

  function mettreAJour(dt) {
    // Progression adoucie : la caméra et tout le récit suivent le défilement sans à-coup
    p = animer ? p + (pCible - p) * (1 - Math.exp(-dt * 5)) : pCible;
    if (Math.abs(pCible - p) < 0.0004) p = pCible;

    // Caméra
    pointeur.lx += (pointeur.x - pointeur.lx) * (1 - Math.exp(-dt * 3));
    pointeur.ly += (pointeur.y - pointeur.ly) * (1 - Math.exp(-dt * 3));
    const pose = poseCamera(p);
    const az = MathUtils.degToRad(pose.azimut + pointeur.lx * 3);
    const el = MathUtils.degToRad(pose.elevation - pointeur.ly * 2);
    const d = pose.distance * fit * recul;
    const [cx, cy, cz] = pose.cible;
    camera.position.set(cx + d * Math.cos(el) * Math.sin(az), cy + d * Math.sin(el), cz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(cx, cy, cz);

    // Étiquettes de statut
    const textes = etiquettes(p);
    for (const { cle, e } of Object.values(tags)) e.regler(textes[cle]);

    // Table 12 : l'anneau s'allume pendant le service, puis passe au vert quand elle est servie
    const anneau = anneauxTables.get("12");
    const servi = p >= JALONS.servi;
    const actif = p >= JALONS.voix;
    anneau.material.color.set(servi ? VERT : actif ? BLEU : BLANC);
    anneau.material.opacity = servi ? 0.9 : actif ? 0.7 : 0.3;

    // Le serveur (calculé d'abord : les ondes de voix partent de lui)
    const sv = serveur(p);

    // Ondes de voix : trois anneaux qui s'élargissent autour du serveur pendant qu'il dicte
    // sa commande dans son casque, à la table 12
    const voix = lisser((p - JALONS.voix) / 0.015) * (1 - lisser((p - JALONS.ordre) / 0.02));
    ondes.forEach((o, i) => {
      const s = animer ? ((temps * 0.45 + i / 3) % 1) : 0.3 + i * 0.25;
      o.position.set(sv.x, 0.05, sv.z);
      o.scale.setScalar(0.5 + s * 2.5);
      o.material.opacity = voix * (1 - s) * 0.7;
    });

    // Petit balancement quand il marche (entrée en salle, puis trajet du plateau)
    const pas = animer && (sv.marche || sv.enRoute) ? 0.025 * Math.abs(Math.sin(temps * 9)) : 0;
    silhouette.position.set(sv.x, 0.31 + pas, sv.z);
    plateau.visible = sv.porte;
    halo.material.opacity = (sv.alerte || sv.enRoute) ? 0.5 + (animer ? 0.4 * Math.sin(temps * 6) : 0.2) : 0;
    etiquetteServeur.sprite.position.set(sv.x, 1.15, sv.z);
    // Le trajet : aperçu dès l'alerte, tracé au fur et à mesure du déplacement
    apercu.material.opacity = 0.4 * lisser((p - JALONS.alerte) / 0.04) * (1 - lisser((p - JALONS.servi) / 0.04));
    const trace = Math.floor((sv.porte ? sv.u : 0) * (indexTotal / 3)) * 3;
    tube.geometry.setDrawRange(0, trace);
    tube.material.opacity = 0.95 * (1 - lisser((p - 0.97) / 0.03));
    ancien.material.opacity = 0.55 * lisser((p - 0.56) / 0.04) * (1 - lisser((p - 0.82) / 0.06));
    noeuds[0].material.color.set(p >= JALONS.barPret && p < JALONS.plateau ? VERT : BLANC);
    noeuds[1].material.color.set(p >= JALONS.cuisinePret && p < JALONS.plateau ? VERT : BLANC);

    // Collègues
    for (const c of collegues) {
      const u = animer ? 0.5 - 0.5 * Math.cos(temps * c.vitesse + c.phase) : 0.4;
      c.m.position.set(c.x, 0.25, c.z0 + (c.z1 - c.z0) * u);
    }

    // Flux : chaque comète est visible pendant sa fenêtre de progression
    fluxDefs.forEach((f, i) => {
      const poids = (f.fenetre ? lisser((p - f.fenetre[0]) / 0.03) * (1 - lisser((p - f.fenetre[1]) / 0.03)) : 1) * (f.force ?? 1);
      const tete = animer ? ((temps * f.vitesse) / f.longueur + f.decalage) % 1 : 0.55;
      for (let k = 0; k < TRAINEE; k++) {
        const u = tete - (k * 0.3) / f.longueur;
        const [x, z] = suivre(f.route, u < 0 ? 0 : u);
        const j = (i * TRAINEE + k) * 3;
        fluxPos[j] = x; fluxPos[j + 1] = 0.14; fluxPos[j + 2] = z;
        const lum = u < 0 ? 0 : poids * Math.pow(1 - k / TRAINEE, 1.6);
        fluxCol[j] = f.couleur.r * lum; fluxCol[j + 1] = f.couleur.g * lum; fluxCol[j + 2] = f.couleur.b * lum;
      }
    });
    fluxGeo.attributes.position.needsUpdate = true;
    fluxGeo.attributes.color.needsUpdate = true;

    // Poussières : elles montent lentement
    if (animer) {
      for (let i = 0; i < NB_POUSSIERES; i++) {
        let y = poussPos[i * 3 + 1] + poussVit[i] * dt;
        if (y > 9) y = 0;
        poussPos[i * 3 + 1] = y;
      }
      poussGeo.attributes.position.needsUpdate = true;
    }

    // Taille des étiquettes : constante à l'écran
    camera.updateMatrixWorld();
    eviterChevauchements();
    for (const { e } of Object.values(tags)) mettreAJourEtiquette(e);
    for (const e of fixes) mettreAJourEtiquette(e);
  }

  function dessiner(ms) {
    if (arrete || auRepos) return;
    const dt = Math.min(0.1, Math.max(0, (ms - dernier) / 1000));
    dernier = ms;
    temps += dt;
    mettreAJour(dt);
    renderer.render(scene, camera);
    if (animer) image = requestAnimationFrame(dessiner);
    else if (p !== pCible) image = requestAnimationFrame(dessiner);
  }

  // Animations réduites : on ne dessine que lorsque quelque chose change
  function reveiller() {
    if (arrete || animer || auRepos) return;
    cancelAnimationFrame(image);
    image = requestAnimationFrame(dessiner);
  }

  canvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); arreter(); surPerte(); });
  const observateur = new ResizeObserver(() => { ajusterVue(); reveiller(); });
  observateur.observe(canvas);
  if (fenetre) observateur.observe(fenetre);
  ajusterVue();
  image = requestAnimationFrame(dessiner);

  function arreter() {
    if (arrete) return;
    arrete = true;
    cancelAnimationFrame(image);
    observateur.disconnect();
    window.removeEventListener("pointermove", surPointeur);
    window.removeEventListener("deviceorientation", surGyro);
    scene.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { m.map?.dispose(); m.dispose(); }
    });
    disque.dispose();
    renderer.dispose();
  }

  return {
    definirProgression(valeur) { pCible = limiter(valeur); if (!animer) p = pCible; reveiller(); },
    redimensionner() { ajusterVue(); reveiller(); },
    // Au repos (la scène est cachée) : on n'appelle plus requestAnimationFrame ; au réveil, on repart
    // de l'instant présent (pas de saut d'animation)
    suspendre(oui) {
      oui = Boolean(oui);
      if (arrete || oui === auRepos) return;
      auRepos = oui;
      cancelAnimationFrame(image);
      if (!oui) { dernier = performance.now(); image = requestAnimationFrame(dessiner); }
    },
    arreter,
  };
}
