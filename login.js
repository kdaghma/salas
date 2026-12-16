// Page d'accueil et de connexion (login.html), sans framework.
//   1. Présentation : la maquette 3D (scene3d.js) et le moniteur (hud.js) racontent un service en
//      trois chapitres, au fil du défilement ou d'une démo automatique. Un seul nombre pilote tout :
//      la progression p (0 → 1), calculée ici et expliquée dans histoire.js.
//   2. Connexion Supabase (e-mail + mot de passe) dans un tiroir : lecture du rôle dans « profils »,
//      puis redirection : admin → admin.html ; serveur, barman, cuisine → index.html.
//   3. « Mot de passe oublié » et choix d'un nouveau mot de passe (lien reçu par e-mail).
//   4. La suite de la page (problème, solution, étapes, avantages, offre) : sections qui apparaissent
//      au défilement, et formulaire « essai gratuit » (règles dans contact.js, envoi à api/contact.js).
// Le script ne pose AUCUN style : il change des classes et des attributs. Tout le dessin est dans
// login.css (la CSP interdit les styles en ligne). Voir docs/CONNEXION.md et docs/INTERFACE.md.
import {
  chargerConfig, creerAuth, sessionGardee, oublierSession, lireRetour, pageDuRole,
  ErreurConnexion, FORMAT_EMAIL, MDP_MIN, PAGE_CONNEXION,
} from "./auth.js";
import { limiter, lisser, chapitreDe, NB_CHAPITRES } from "./histoire.js";
import { creerHud } from "./hud.js";
import { verifierDemande } from "./contact.js";

const $ = (id) => document.getElementById(id);
const racine = document.documentElement;
const animer = !matchMedia("(prefers-reduced-motion: reduce)").matches;
const tactile = matchMedia("(pointer: coarse)").matches;
const CLE_CONNU = "salle.acces-rapide"; // ce téléphone a déjà servi à se connecter : le tiroir s'ouvre tout seul
const PAS_CONFIGURE = "La connexion n'est pas encore configurée : ajoutez SUPABASE_URL et SUPABASE_ANON_KEY dans Vercel.";
const PROFIL_INTROUVABLE = "Profil introuvable — contactez votre responsable";
const DELAI_LIEN = 60;  // secondes entre deux « Mot de passe oublié » (Supabase impose aussi une limite)
const DUREE_DEMO = 30000; // millisecondes
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let auth = null;          // client Supabase Auth, créé une fois la configuration reçue
let sessionLien = null;   // session donnée par un lien e-mail : gardée en mémoire seulement
let finAttenteLien = 0;   // « Mot de passe oublié » bloqué jusqu'à cette heure
let hud = null;           // le moniteur (hud.js)
let scene = null;         // la maquette 3D (scene3d.js), absente si WebGL manque

// ===================================================================
// Présentation : le défilement donne la progression p
// ===================================================================

function installerHistoire() {
  const piste = $("piste");
  const plateau = $("histoire");
  const chapitres = [...document.querySelectorAll(".chapitre")];
  const rails = [...document.querySelectorAll(".rail progress")];
  const section = $("nav-section"); // la barre du haut indique le chapitre, puis la section en cours
  const suite = $("suite");
  const blocs = [...suite.querySelectorAll("[data-section]")];
  // Nom d'un chapitre : son mot en gras, sans le point final
  const nomDe = (c) => (c.querySelector("strong")?.textContent ?? "").replace(/\.$/, "");
  let course = 1;   // distance de défilement qui correspond à p = 1
  let demande = 0;
  let courant = -1;

  const mesurer = () => { course = Math.max(1, piste.offsetHeight - plateau.offsetHeight); };

  function appliquer() {
    demande = 0;
    const p = limiter(window.scrollY / course);
    hud?.definirProgression(p);
    scene?.definirProgression(p);
    const { index } = chapitreDe(p);
    if (index !== courant) {
      courant = index;
      chapitres.forEach((c, i) => c.classList.toggle("actif", i === index));
    }
    // Nom dans la barre : le chapitre en cours, puis la dernière section de la suite passée sous la
    // ligne de lecture (40 % de la hauteur de l'écran)
    let nom = chapitres[index] ? nomDe(chapitres[index]) : "";
    for (const b of blocs) if (b.getBoundingClientRect().top < innerHeight * 0.4) nom = b.dataset.section;
    if (section.textContent !== nom) section.textContent = nom;
    // La suite recouvre tout l'écran : la 3D et le moniteur se mettent au repos (batterie)
    const recouvert = suite.getBoundingClientRect().top <= 0;
    racine.classList.toggle("apres-histoire", recouvert);
    scene?.suspendre(recouvert);
    hud?.suspendre(recouvert);
    rails.forEach((r, i) => { r.value = limiter(p * NB_CHAPITRES - i); }); // l'avancement de chaque chapitre
    racine.classList.toggle("defile", window.scrollY > 24);
  }

  const surveiller = () => { demande ||= requestAnimationFrame(appliquer); };
  addEventListener("scroll", surveiller, { passive: true });
  addEventListener("resize", () => { mesurer(); surveiller(); });
  mesurer();
  appliquer();
  return { course: () => course, rafraichir: appliquer };
}

// ===================================================================
// Démo : la page défile toute seule, la personne reprend la main quand elle veut
// ===================================================================

function installerDemo(histoire) {
  const barre = $("demo-barre");
  const progres = $("demo-progres");
  const texte = $("demo-texte");
  let actif = false;
  let image = 0;
  let ecoule = 0;
  let dernier = 0;

  const allerA = (p) => window.scrollTo({ top: p * histoire.course(), behavior: "instant" });
  // Animations réduites : trois arrêts sur image au lieu d'un mouvement continu
  const paliers = (u) => (u < 0.33 ? 0.1 : u < 0.66 ? 0.5 : u < 0.97 ? 0.85 : 1);
  const courbe = (u) => 0.7 * u + 0.3 * lisser(u); // un peu plus lent au début et à la fin

  const surMain = () => arreter(false);

  function arreter(fini) {
    if (!actif) return;
    actif = false;
    cancelAnimationFrame(image);
    for (const ev of ["wheel", "touchstart", "keydown"]) removeEventListener(ev, surMain);
    racine.classList.remove("demo");
    if (fini) { barre.dataset.etat = "fini"; texte.textContent = "Démo terminée"; } else { barre.hidden = true; }
  }

  function lancer() {
    if (actif) return;
    actif = true;
    ecoule = 0;
    dernier = performance.now();
    racine.classList.add("demo");
    barre.hidden = false;
    barre.dataset.etat = "en-cours";
    texte.textContent = "Démo en cours";
    progres.value = 0;
    allerA(0);
    // Toute action de la personne (molette, doigt, clavier) arrête la démo et lui rend la main
    for (const ev of ["wheel", "touchstart", "keydown"]) addEventListener(ev, surMain, { passive: true });
    const pas = (t) => {
      if (!actif) return;
      ecoule += Math.min(100, t - dernier); // un onglet en veille ne fait pas avancer la démo
      dernier = t;
      const u = limiter(ecoule / DUREE_DEMO);
      allerA(animer ? courbe(u) : paliers(u));
      progres.value = u;
      if (u >= 1) { arreter(true); return; }
      image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
  }

  for (const b of document.querySelectorAll(".lancer-demo")) b.addEventListener("click", lancer);
  $("demo-stop").addEventListener("click", () => arreter(false));
  $("demo-rejouer").addEventListener("click", lancer);
  return { arreter: () => arreter(false) };
}

// ===================================================================
// Scène 3D : chargée après la vérification de la session (une personne déjà connectée ne la télécharge pas)
// ===================================================================

// Sans WebGL (vieux téléphone, accélération désactivée), la page se passe de 3D : on ne télécharge pas
// Three.js pour rien et la console reste propre.
function webglDisponible() {
  try {
    const essai = document.createElement("canvas");
    const gl = essai.getContext("webgl2") || essai.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // libère aussitôt ce contexte d'essai
    return Boolean(gl);
  } catch {
    return false;
  }
}

async function chargerScene(histoire) {
  if (!webglDisponible()) return;
  try {
    const { creerScene } = await import("./scene3d.js");
    scene = await creerScene($("scene3d"), {
      fenetre: $("fenetre3d"), animer, tactile,
      surPerte: () => { scene = null; racine.classList.remove("scene-prete"); },
    });
    racine.classList.add("scene-prete");
    histoire.rafraichir(); // donne la progression actuelle à la scène
  } catch {
    scene = null; // pas de WebGL, ou fichier introuvable : la page se passe de 3D, le reste fonctionne
  }
}

// ===================================================================
// Tiroir (dialogue natif) : la connexion
// ===================================================================

function creerTiroir(dialogue) {
  let minuteur = 0;
  function ouvrir() {
    if (dialogue.open) return;
    clearTimeout(minuteur);
    if (typeof dialogue.showModal === "function") dialogue.showModal(); else dialogue.setAttribute("open", "");
    // Deux images : le tiroir est d'abord posé hors écran, puis il glisse en place
    requestAnimationFrame(() => requestAnimationFrame(() => dialogue.classList.add("ouvert")));
  }
  function fermer() {
    if (!dialogue.open) return;
    dialogue.classList.remove("ouvert");
    clearTimeout(minuteur);
    minuteur = setTimeout(() => dialogue.close(), animer ? 380 : 0);
  }
  dialogue.addEventListener("cancel", (ev) => { ev.preventDefault(); fermer(); }); // Échap : même animation
  dialogue.addEventListener("click", (ev) => { if (ev.target === dialogue) fermer(); }); // clic sur le fond
  for (const b of dialogue.querySelectorAll("[data-fermer]")) b.addEventListener("click", fermer);
  return { ouvrir, fermer };
}

// ===================================================================
// Messages et état des boutons
// ===================================================================

const zoneMessage = () => ($("bloc-nouveau").hidden ? $("message") : $("message-nouveau"));

function dire(texte, genre = "erreur") {
  const m = zoneMessage();
  m.className = `message ${genre}`;
  m.textContent = texte; // textContent : aucun HTML interprété
}
const taire = () => { $("message").textContent = ""; $("message-nouveau").textContent = ""; };

// Message d'une erreur : déjà en français si elle vient d'auth.js, sinon un message générique
function messageDe(e) {
  if (e instanceof ErreurConnexion) return e.message;
  console.error(e);
  return "La connexion a échoué. Réessayez.";
}

// Pendant un appel : tout est bloqué, le bouton principal montre une roue et dit ce qui se passe
function occuper(texte) {
  for (const el of document.querySelectorAll("#formulaire input, #formulaire button, #nouveau input, #nouveau button, #oublie")) {
    el.disabled = Boolean(texte);
  }
  for (const b of [$("valider"), $("enregistrer")]) {
    b.querySelector(".libelle").textContent = texte || b.dataset.texte;
    b.querySelector(".roue").hidden = !texte;
    b.setAttribute("aria-busy", String(Boolean(texte)));
  }
  if (!texte) majOublie();
}

// « Mot de passe oublié » : bloqué une minute après un envoi, avec le compte à rebours
function majOublie() {
  const b = $("oublie");
  const reste = Math.ceil((finAttenteLien - Date.now()) / 1000);
  b.disabled = reste > 0 || $("valider").disabled;
  b.textContent = reste > 0 ? `${b.dataset.texte} (${reste} s)` : b.dataset.texte;
  if (reste > 0) setTimeout(majOublie, 1000);
}

// ===================================================================
// Connexion
// ===================================================================

// Client Supabase Auth ; la configuration est redemandée si elle n'a pas pu être lue (réseau)
async function client() {
  if (auth) return auth;
  const config = await chargerConfig();
  if (!config) throw new ErreurConnexion(PAS_CONFIGURE, "non_configure");
  auth = creerAuth(config);
  return auth;
}

// Lit le rôle puis ouvre la bonne page. Profil absent ou rôle inconnu : déconnexion et message clair.
async function entrer(session, { depart = false } = {}) {
  const profil = await auth.profil(session);
  const page = profil && pageDuRole(profil.role);
  if (!page) {
    await auth.seDeconnecter();
    throw new ErreurConnexion(PROFIL_INTROUVABLE, "sans_role");
  }
  try { localStorage.setItem(CLE_CONNU, "1"); } catch { /* stockage interdit */ }
  if (depart && animer) {
    racine.classList.add("sortie"); // la page s'efface avant d'ouvrir la suivante
    await pause(320);
  }
  location.replace(page); // replace : le bouton « retour » ne ramène pas ici
}

async function seConnecter(ev) {
  ev.preventDefault();
  const email = $("email").value.trim();
  const mdp = $("mdp").value;
  if (!FORMAT_EMAIL.test(email)) { dire("Adresse e-mail invalide."); $("email").focus(); return; }
  if (!mdp) { dire("Entrez votre mot de passe."); $("mdp").focus(); return; }
  if (navigator.onLine === false) { dire("Pas de connexion Internet"); return; }

  taire();
  occuper("Connexion sécurisée…");
  try {
    const a = await client();
    const session = await a.seConnecter(email, mdp);
    $("mdp").value = ""; // le mot de passe ne reste pas dans la page
    await entrer(session, { depart: true });
  } catch (e) {
    occuper("");
    dire(messageDe(e));
    if (e.code === "invalid_credentials" || e.code === "invalid_grant") {
      $("mdp").value = "";
      $("mdp").focus();
    }
  }
}

async function motDePasseOublie() {
  const email = $("email").value.trim();
  if (!FORMAT_EMAIL.test(email)) {
    dire("Entrez d'abord votre e-mail ci-dessus, puis appuyez de nouveau sur « Mot de passe oublié ».");
    $("email").focus();
    return;
  }
  if (navigator.onLine === false) { dire("Pas de connexion Internet"); return; }
  taire();
  occuper("Envoi…");
  try {
    await (await client()).envoyerLien(email, location.origin + PAGE_CONNEXION);
    finAttenteLien = Date.now() + DELAI_LIEN * 1000;
    occuper("");
    // Même réponse que le compte existe ou non : on ne révèle pas qui a un compte
    dire("Si un compte existe pour cette adresse, un e-mail vient de partir. Ouvrez le lien qu'il contient sur ce téléphone.", "info");
  } catch (e) {
    occuper("");
    dire(messageDe(e));
  }
}

async function enregistrerNouveau(ev) {
  ev.preventDefault();
  const a = $("mdp1").value;
  const b = $("mdp2").value;
  if (a.length < MDP_MIN) { dire(`Le mot de passe doit faire au moins ${MDP_MIN} caractères.`); $("mdp1").focus(); return; }
  if (a !== b) { dire("Les deux mots de passe ne sont pas identiques."); $("mdp2").focus(); return; }
  if (navigator.onLine === false) { dire("Pas de connexion Internet"); return; }
  taire();
  occuper("Enregistrement…");
  try {
    if (!sessionLien) throw new ErreurConnexion("Ce lien n'est plus valable. Redemandez « Mot de passe oublié ».");
    await (await client()).changerMotDePasse(sessionLien, a);
    $("mdp1").value = "";
    $("mdp2").value = "";
    auth.garder(sessionLien);
    await entrer(sessionLien, { depart: true });
  } catch (e) {
    occuper("");
    dire(messageDe(e));
  }
}

// Bouton « Afficher » : montre le mot de passe le temps de vérifier ce qu'on a tapé
function installerVoir() {
  for (const b of document.querySelectorAll(".voir")) {
    b.addEventListener("click", () => {
      const champ = $(b.dataset.champ);
      const visible = champ.type === "password";
      champ.type = visible ? "text" : "password";
      b.textContent = visible ? "Masquer" : "Afficher";
      b.setAttribute("aria-pressed", String(visible));
      champ.focus();
    });
  }
}

// ===================================================================
// Suite de la page : les sections apparaissent au défilement
// ===================================================================

// Chaque élément .revele apparaît quand il arrive à l'écran, et les dessins des étapes partent à ce
// moment-là. Sans IntersectionObserver, ou avec « Réduire les animations », rien n'est caché.
function installerRevelation() {
  if (!animer || !("IntersectionObserver" in window)) return;
  const observateur = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("vu");
      observateur.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  for (const el of document.querySelectorAll(".revele")) observateur.observe(el);
  racine.classList.add("revelation");
}

// ===================================================================
// Formulaire « essai gratuit » : vérifié ici pour aider la personne, revérifié par api/contact.js
// ===================================================================

// Nom du champ (contact.js) → identifiant dans login.html
const CHAMPS_CONTACT = {
  restaurant: "c-restaurant", nom: "c-nom", email: "c-email", telephone: "c-telephone",
  ville: "c-ville", couverts: "c-couverts", message: "c-message", accord: "c-accord",
};
const debutPage = Date.now(); // le serveur ignore un envoi plus rapide que DELAI_MIN (robots)

function installerContact() {
  const formulaire = $("contact");
  const bouton = $("envoyer-contact");
  const zone = $("message-contact");
  let enCours = false;

  const direContact = (texte) => { zone.className = "message erreur"; zone.textContent = texte; }; // textContent : aucun HTML
  const viser = (champ) => {
    const id = typeof champ === "string" && Object.hasOwn(CHAMPS_CONTACT, champ) ? CHAMPS_CONTACT[champ] : "";
    if (id) $(id).focus();
  };
  const occuperContact = (oui) => {
    for (const el of formulaire.querySelectorAll("input, select, textarea, button")) el.disabled = oui;
    bouton.querySelector(".libelle").textContent = oui ? "Envoi…" : bouton.dataset.texte;
    bouton.querySelector(".roue").hidden = !oui;
    bouton.setAttribute("aria-busy", String(oui));
  };

  formulaire.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (enCours) return; // pas de double envoi
    const corps = {};
    for (const [nom, id] of Object.entries(CHAMPS_CONTACT)) corps[nom] = nom === "accord" ? $(id).checked : $(id).value;
    corps.site = $("c-site").value; // piège à robots (vide pour une personne)
    corps.delai = Date.now() - debutPage;

    const verif = verifierDemande(corps);
    if (verif.erreur) { direContact(verif.erreur); viser(verif.champ); return; }
    if (navigator.onLine === false) { direContact("Pas de connexion Internet"); return; }

    zone.textContent = "";
    enCours = true;
    occuperContact(true);
    try {
      const rep = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corps),
        signal: AbortSignal.timeout?.(15000),
      });
      const r = await rep.json().catch(() => null);
      if (!rep.ok) {
        occuperContact(false);
        direContact(rep.status === 429 ? "Trop d'envois depuis cette connexion. Attendez une minute puis réessayez."
          : typeof r?.erreur === "string" && r.erreur.length < 200 ? r.erreur
            : "Envoi impossible pour le moment. Réessayez dans quelques minutes.");
        viser(r?.champ);
        return;
      }
      formulaire.hidden = true;
      $("contact-merci").hidden = false;
      $("contact-merci").focus();
    } catch {
      occuperContact(false);
      direContact("Le réseau ne répond pas. Réessayez.");
    } finally {
      enCours = false;
    }
  });
}

// ===================================================================
// Démarrage
// ===================================================================

async function demarrer() {
  installerVoir();
  installerRevelation();
  installerContact();
  const tiroir = creerTiroir($("tiroir"));
  let demo = null; // la démo (créée plus bas) : se connecter l'arrête
  const ouvrirConnexion = () => { demo?.arreter(); tiroir.ouvrir(); };
  $("ouvrir-tiroir").addEventListener("click", ouvrirConnexion);
  for (const b of document.querySelectorAll("[data-ouvrir='tiroir']")) b.addEventListener("click", ouvrirConnexion);
  $("formulaire").addEventListener("submit", seConnecter);
  $("nouveau").addEventListener("submit", enregistrerNouveau);
  $("oublie").addEventListener("click", motDePasseOublie);

  // Retour d'un lien reçu par e-mail : lu, puis effacé aussitôt de l'adresse (jetons)
  const retour = lireRetour(location.hash);
  // login.html?sortie : changer de compte sur un téléphone partagé (la session est annulée)
  const sortie = new URLSearchParams(location.search).has("sortie");
  // (une simple ancre de la page, comme #essai, reste : ce n'est pas un jeton)
  const ancre = /^#[a-z-]{1,30}$/.test(location.hash) && document.getElementById(location.hash.slice(1));
  if (location.search || (location.hash && !ancre)) history.replaceState(null, "", location.pathname + (ancre ? location.hash : ""));
  if (sortie) {
    try { await (await client()).seDeconnecter(); } catch { /* hors ligne : oubliée quand même plus bas */ }
    oublierSession();
  }

  // Une session existe déjà sur ce téléphone : écran « Reconnexion… » le temps de vérifier
  const gardee = !retour && sessionGardee();
  const choisirMdp = Boolean(retour?.session) && (retour.type === "recovery" || retour.type === "invite");
  if (gardee || (retour?.session && !choisirMdp)) racine.classList.add("verification");

  let message = null;      // { texte, genre } à montrer dans le tiroir
  let ouvrirTiroir = false;
  let bloque = false;      // connexion pas configurée : les boutons restent bloqués
  try {
    await client();
    if (retour?.erreur) {
      message = { texte: retour.erreur, genre: "erreur" };
      ouvrirTiroir = true;
    } else if (choisirMdp) {
      sessionLien = retour.session; // jamais enregistrée tant que le mot de passe n'est pas choisi
      ouvrirTiroir = true;
    } else if (retour?.session) {
      auth.garder(retour.session);
      await entrer(retour.session);
      return;
    } else if (gardee) {
      // Session expirée ou annulée : pas de message, le formulaire suffit (sauf réseau coupé)
      const session = await auth.sessionValide().catch((e) => { if (e.code === "reseau") throw e; return null; });
      if (session) { await entrer(session); return; }
    }
  } catch (e) {
    message = { texte: messageDe(e), genre: "erreur" };
    ouvrirTiroir = true;
    bloque = e.code === "non_configure";
  }
  if (sortie && !message) message = { texte: "Vous êtes déconnecté. Le compte suivant peut se connecter.", genre: "info" };
  if (sortie) ouvrirTiroir = true;
  let connu = false;
  try { connu = localStorage.getItem(CLE_CONNU) === "1"; } catch { /* stockage interdit */ }
  if (connu) ouvrirTiroir = true; // un téléphone d'équipe : on va droit au formulaire

  racine.classList.remove("verification");
  if (!bloque) occuper("");

  // Présentation : défilement, moniteur, démo, puis la maquette 3D (chargée à part)
  const histoire = installerHistoire();
  hud = creerHud($("hud"), { animer });
  demo = installerDemo(histoire);
  histoire.rafraichir();
  chargerScene(histoire);

  if (choisirMdp) {
    $("bloc-connexion").hidden = true;
    $("bloc-nouveau").hidden = false;
  }
  if (message) dire(message.texte, message.genre);
  if (ouvrirTiroir) tiroir.ouvrir();
  if (choisirMdp) $("mdp1").focus(); // lien reçu par e-mail : on tape tout de suite le nouveau mot de passe
}

demarrer();
