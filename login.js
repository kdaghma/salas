// Page de connexion (login.html), sans framework.
//   1. Présentation : la salle en 3D ; les serveurs se déplacent au fil du défilement, puis le
//      plateau arrive avec le formulaire.
//   2. Connexion Supabase (e-mail + mot de passe), lecture du rôle dans « profils », puis
//      redirection : admin → admin.html ; serveur, barman, cuisine → index.html.
//   3. « Mot de passe oublié » et choix d'un nouveau mot de passe (lien reçu par e-mail).
// Le script ne pose AUCUN style : il change seulement des classes et l'attribut data-etape.
// Toutes les animations sont dans login.css (la CSP interdit les styles en ligne).
// Voir docs/CONNEXION.md.
import {
  chargerConfig, creerAuth, sessionGardee, oublierSession, lireRetour, pageDuRole,
  ErreurConnexion, FORMAT_EMAIL, MDP_MIN, PAGE_CONNEXION,
} from "./auth.js";

const $ = (id) => document.getElementById(id);
const racine = document.documentElement;
const animer = !matchMedia("(prefers-reduced-motion: reduce)").matches;
const CLE_INTRO = "salle.intro-vue"; // présentation déjà vue : on va droit au plateau
const PAS_CONFIGURE = "La connexion n'est pas encore configurée : ajoutez SUPABASE_URL et SUPABASE_ANON_KEY dans Vercel.";
const DELAI_LIEN = 60; // secondes entre deux « Mot de passe oublié » (Supabase impose aussi une limite)
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let auth = null;          // client Supabase Auth, créé une fois la configuration reçue
let sessionLien = null;   // session donnée par un lien e-mail : gardée en mémoire seulement
let finAttenteLien = 0;   // « Mot de passe oublié » bloqué jusqu'à cette heure

// ===================================================================
// Présentation animée
// ===================================================================

function installerHistoire() {
  const scene = $("scene");
  const etapes = [...document.querySelectorAll(".etape")];
  const legendes = etapes.map((e) => e.querySelector(".legende"));
  const arrivee = $("arrivee");
  const fin = etapes.length; // dernière étape de la scène : les serveurs apportent le plateau
  let courante = -1;
  let demande = 0;
  let minuteur = 0;

  if (animer) racine.classList.add("anime");

  function allerA(n) {
    if (n === courante) return;
    courante = n;
    scene.dataset.etape = String(n);
    etapes.forEach((e, i) => e.classList.toggle("actif", i === n));
    // Les serveurs marchent pendant leur déplacement (1,4 s, comme la transition CSS), puis s'arrêtent
    scene.classList.add("marche");
    clearTimeout(minuteur);
    minuteur = setTimeout(() => scene.classList.remove("marche"), 1400);
  }

  // Étape = dernière légende entrée dans le bas de l'écran ; le plateau arrive en fin de page
  function regarder() {
    demande = 0;
    const h = window.innerHeight;
    let n = 0;
    legendes.forEach((l, i) => { if (l.getBoundingClientRect().top < h * 0.8) n = i; });
    const auPlateau = arrivee.getBoundingClientRect().top < h * 0.65;
    if (auPlateau) { n = fin; plateauArrive(); }
    racine.classList.toggle("au-plateau", auPlateau);
    allerA(n);
  }

  const surveiller = () => { demande ||= requestAnimationFrame(regarder); };
  addEventListener("scroll", surveiller, { passive: true });
  addEventListener("resize", surveiller);
  // Quelqu'un qui arrive au clavier dans le formulaire : le plateau est là tout de suite
  $("plateau").addEventListener("focusin", plateauArrive);

  // Présentation déjà vue sur ce téléphone : directement au plateau
  let dejaVue = false;
  try { dejaVue = localStorage.getItem(CLE_INTRO) === "1"; } catch { /* stockage interdit */ }
  if (dejaVue) allerAuPlateau();
  regarder();
}

function plateauArrive() {
  const plateau = $("plateau");
  if (plateau.classList.contains("arrive")) return;
  plateau.classList.add("arrive");
  try { localStorage.setItem(CLE_INTRO, "1"); } catch { /* stockage interdit */ }
}

function allerAuPlateau() {
  $("arrivee").scrollIntoView({ behavior: "instant", block: "start" });
  plateauArrive();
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

// Pendant un appel : tout est bloqué, le bouton principal dit ce qui se passe
function occuper(texte) {
  for (const el of document.querySelectorAll(".ticket input, .ticket button")) el.disabled = Boolean(texte);
  for (const b of [$("valider"), $("enregistrer")]) b.textContent = texte || b.dataset.texte;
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

// Lit le rôle puis ouvre la bonne page. Rôle absent ou inconnu : déconnexion et message clair.
async function entrer(session, { depart = false } = {}) {
  const profil = await auth.profil(session);
  const page = profil && pageDuRole(profil.role);
  if (!page) {
    await auth.seDeconnecter();
    throw new ErreurConnexion("Ce compte n'a pas encore de rôle. Demandez à votre responsable de l'ajouter.", "sans_role");
  }
  if (depart && animer) {
    $("plateau").classList.add("part"); // le plateau repart avant d'ouvrir la page
    await pause(420);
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
  occuper("Connexion…");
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

function montrerNouveau() {
  $("bloc-connexion").hidden = true;
  $("bloc-nouveau").hidden = false;
  allerAuPlateau();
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
// Démarrage
// ===================================================================

async function demarrer() {
  installerHistoire();
  installerVoir();
  $("formulaire").addEventListener("submit", seConnecter);
  $("nouveau").addEventListener("submit", enregistrerNouveau);
  $("oublie").addEventListener("click", motDePasseOublie);

  // Retour d'un lien reçu par e-mail : lu, puis effacé aussitôt de l'adresse (jetons)
  const retour = lireRetour(location.hash);
  // login.html?sortie : changer de compte sur un téléphone partagé (la session est annulée)
  const sortie = new URLSearchParams(location.search).has("sortie");
  if (location.hash || location.search) history.replaceState(null, "", location.pathname);
  if (sortie) {
    try { await (await client()).seDeconnecter(); } catch { /* hors ligne : oubliée quand même plus bas */ }
    oublierSession();
    allerAuPlateau();
    dire("Vous êtes déconnecté. Le compte suivant peut se connecter.", "info");
  }

  // Une session existe déjà sur ce téléphone : écran « Reconnexion… » le temps de vérifier
  const gardee = !retour && sessionGardee();
  const choisirMdp = Boolean(retour?.session) && (retour.type === "recovery" || retour.type === "invite");
  if (gardee || (retour?.session && !choisirMdp)) racine.classList.add("verification");

  try {
    await client();
    if (retour?.erreur) {
      allerAuPlateau();
      dire(retour.erreur);
    } else if (choisirMdp) {
      sessionLien = retour.session; // jamais enregistrée tant que le mot de passe n'est pas choisi
      montrerNouveau();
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
    allerAuPlateau();
    dire(messageDe(e));
    if (e.code === "non_configure") { racine.classList.remove("verification"); return; } // boutons restent bloqués
  }
  racine.classList.remove("verification");
  occuper("");
}

demarrer();
