// Connexion des comptes (Supabase Auth), sans bibliothèque : de simples appels fetch.
// Utilisé par login.html (login.js) et admin.html (admin.js). Voir docs/CONNEXION.md.
//
// Règles de sécurité :
//   - Le navigateur ne connaît QUE l'adresse Supabase et la clé publique (anon / publishable),
//     données par /api/config. La clé secrète (service_role) ne quitte jamais Vercel.
//   - Le mot de passe n'est JAMAIS gardé : il part une seule fois vers Supabase, puis le champ
//     est vidé. Seule la session (jetons signés par Supabase, à durée limitée) est gardée.
//   - Le rôle est lu dans la table « profils », protégée par RLS : chacun ne lit que sa ligne
//     et personne ne peut modifier son propre rôle (supabase/migrations/).
//   - Redirections vers une liste FIXE de pages : aucune adresse venue de l'extérieur.

// Rôle → page d'arrivée. Tout rôle absent de cette liste est refusé.
export const PAGES = Object.freeze({ admin: "/admin.html", serveur: "/", barman: "/", cuisine: "/" });
export const PAGE_CONNEXION = "/login.html";
export const MDP_MIN = 8;

const CLE_SESSION = "salle.connexion";
const DELAI = 10000; // au-delà, on considère que le réseau ne répond pas
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMAT_JETON = /^[A-Za-z0-9._~+/=-]{10,4096}$/;
export const FORMAT_EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

// Erreur dont le message est déjà en français, prêt à être affiché
export class ErreurConnexion extends Error {
  constructor(message, code = "") { super(message); this.code = code; }
}

// Page d'arrivée d'un rôle, ou null s'il est inconnu (hasOwn : « constructor » n'est pas un rôle)
export function pageDuRole(role) {
  return typeof role === "string" && Object.hasOwn(PAGES, role) ? PAGES[role] : null;
}

// Traduit une réponse d'erreur de Supabase (Auth ou base) en phrase claire
export function traduireErreur(statut, corps) {
  const c = corps && typeof corps === "object" ? corps : {};
  const code = String(c.error_code || c.error || c.code || "");
  if (code === "invalid_credentials" || code === "invalid_grant") return "E-mail ou mot de passe incorrect";
  if (code === "email_not_confirmed") return "Adresse e-mail pas encore confirmée : ouvrez le lien reçu par e-mail.";
  if (code === "user_banned") return "Ce compte est désactivé. Parlez-en à votre responsable.";
  if (code === "weak_password") return `Mot de passe trop faible : ${MDP_MIN} caractères minimum, avec lettres et chiffres.`;
  if (code === "same_password") return "Choisissez un mot de passe différent de l'ancien.";
  if (code === "PGRST205" || code === "42P01") return "La table « profils » n'existe pas encore : envoyez les migrations Supabase (voir docs/CONNEXION.md).";
  if (statut === 429 || code.startsWith("over_")) return "Trop d'essais. Attendez quelques minutes puis réessayez.";
  if (statut === 401 || statut === 403) return "Session expirée. Reconnectez-vous.";
  if (statut >= 500) return "Le service de connexion ne répond pas. Réessayez dans un instant.";
  return "La connexion a échoué. Réessayez.";
}

// Garde seulement ce qu'il faut d'une réponse de Supabase Auth, après vérification
export function sessionDepuis(rep, maintenant = Date.now()) {
  if (!rep || typeof rep !== "object") return null;
  const { access_token: acces, refresh_token: renouveau } = rep;
  const utilisateur = rep.user?.id ?? rep.utilisateur;
  if (!FORMAT_JETON.test(acces || "") || !FORMAT_JETON.test(renouveau || "") || !FORMAT_UUID.test(utilisateur || "")) return null;
  const duree = Number(rep.expires_in);
  const expire = Number(rep.expires_at) || (Number.isFinite(duree) ? Math.floor(maintenant / 1000) + duree : 0);
  if (!Number.isFinite(expire) || expire <= 0) return null;
  return { access_token: acces, refresh_token: renouveau, expires_at: expire, utilisateur };
}

// Lit le retour d'un lien reçu par e-mail (#access_token=…&type=recovery, ou #error=…)
export function lireRetour(hash, maintenant = Date.now()) {
  const p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  if (p.get("error") || p.get("error_code")) {
    const code = p.get("error_code") || p.get("error");
    return { erreur: code === "otp_expired" ? "Ce lien a expiré ou a déjà servi. Redemandez « Mot de passe oublié »." : "Ce lien n'est pas valable. Redemandez « Mot de passe oublié »." };
  }
  if (!p.get("access_token")) return null;
  // L'identifiant est dans le jeton : on le lit seulement pour savoir à qui appartient la session
  // (Supabase vérifie la signature à chaque appel ; un jeton trafiqué est refusé là-bas)
  let utilisateur = "";
  try {
    const charge = p.get("access_token").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    utilisateur = JSON.parse(atob(charge)).sub;
  } catch { /* jeton illisible */ }
  const session = sessionDepuis({
    access_token: p.get("access_token"), refresh_token: p.get("refresh_token"),
    expires_at: p.get("expires_at"), expires_in: p.get("expires_in"), utilisateur,
  }, maintenant);
  return session ? { type: p.get("type") || "", session } : { erreur: "Ce lien n'est pas valable. Redemandez « Mot de passe oublié »." };
}

// Session gardée sur l'appareil, vérifiée (null si absente ou abîmée). Lecture locale, sans réseau.
export function sessionGardee(stockage = globalThis.localStorage, maintenant = Date.now()) {
  try { return sessionDepuis(JSON.parse(stockage?.getItem(CLE_SESSION) || "null"), maintenant); } catch { return null; }
}

// Oublie la session gardée sur l’appareil (même hors ligne)
export function oublierSession(stockage = globalThis.localStorage) {
  try { stockage?.removeItem(CLE_SESSION); } catch { /* stockage interdit */ }
}

// Adresse Supabase + clé publique, données par le serveur Vercel (null si pas configuré)
export async function chargerConfig(fetcher = fetch) {
  let rep;
  try { rep = await fetcher("/api/config", { cache: "no-store" }); }
  catch { throw new ErreurConnexion("Pas de connexion Internet", "reseau"); }
  const c = await rep.json().catch(() => null);
  if (!rep.ok || !c) throw new ErreurConnexion(rep.status === 429 ? traduireErreur(429) : "Le service de connexion ne répond pas. Réessayez dans un instant.");
  if (!c.actif) return null;
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(c.url || "") || typeof c.cle !== "string" || !c.cle) return null;
  return { url: c.url, cle: c.cle };
}

export function creerAuth({ url, cle, fetcher = (...a) => fetch(...a), stockage = globalThis.localStorage, maintenant = () => Date.now() }) {
  // Un appel à Supabase, avec délai maximal et erreurs traduites
  async function appel(chemin, { methode = "GET", corps, jeton } = {}) {
    const entetes = { apikey: cle, Accept: "application/json" };
    if (jeton) entetes.Authorization = `Bearer ${jeton}`;
    if (corps !== undefined) entetes["Content-Type"] = "application/json";
    const controle = new AbortController();
    const minuteur = setTimeout(() => controle.abort(), DELAI);
    let rep;
    try {
      rep = await fetcher(url + chemin, {
        method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps),
        signal: controle.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      });
    } catch (e) {
      const lent = e?.name === "AbortError";
      throw new ErreurConnexion(lent ? "Le réseau est trop lent. Réessayez." : "Pas de connexion Internet", "reseau");
    } finally { clearTimeout(minuteur); }
    const texte = await rep.text().catch(() => "");
    let donnees = null;
    try { donnees = texte ? JSON.parse(texte) : null; } catch { /* réponse non JSON */ }
    if (!rep.ok) throw new ErreurConnexion(traduireErreur(rep.status, donnees), String(donnees?.error_code || donnees?.error || donnees?.code || rep.status));
    return donnees;
  }

  // ---------- Session gardée sur l'appareil (jamais le mot de passe) ----------
  const lire = () => sessionGardee(stockage, maintenant());
  function garder(session) {
    try { stockage?.setItem(CLE_SESSION, JSON.stringify(session)); } catch { /* stockage plein ou interdit */ }
  }
  const oublier = () => oublierSession(stockage);

  function accepter(rep) {
    const session = sessionDepuis(rep, maintenant());
    if (!session) throw new ErreurConnexion("Réponse inattendue du service de connexion. Réessayez.");
    garder(session);
    return session;
  }

  return {
    lire, garder, oublier,

    // E-mail + mot de passe → session
    async seConnecter(email, motDePasse) {
      return accepter(await appel("/auth/v1/token?grant_type=password", { methode: "POST", corps: { email, password: motDePasse } }));
    },

    // « Mot de passe oublié » : Supabase envoie un lien qui revient sur retour (login.html)
    async envoyerLien(email, retour) {
      await appel(`/auth/v1/recover?redirect_to=${encodeURIComponent(retour)}`, { methode: "POST", corps: { email } });
    },

    // Nouveau mot de passe, avec la session donnée par le lien reçu par e-mail
    async changerMotDePasse(session, motDePasse) {
      await appel("/auth/v1/user", { methode: "PUT", corps: { password: motDePasse }, jeton: session.access_token });
    },

    // Session encore valable ? La renouvelle si elle expire dans moins d'une minute.
    async sessionValide() {
      const s = lire();
      if (!s) return null;
      if (s.expires_at - maintenant() / 1000 > 60) return s;
      try {
        return accepter(await appel("/auth/v1/token?grant_type=refresh_token", { methode: "POST", corps: { refresh_token: s.refresh_token } }));
      } catch (e) {
        if (e.code !== "reseau") oublier(); // session refusée par Supabase : on l'efface
        throw e;
      }
    },

    // Profil de la personne connectée (RLS : seulement sa propre ligne)
    async profil(session) {
      const lignes = await appel(`/rest/v1/profils?select=prenom,role,restaurant_id&id=eq.${encodeURIComponent(session.utilisateur)}`, { jeton: session.access_token });
      const p = Array.isArray(lignes) ? lignes[0] : null;
      if (!p || typeof p.role !== "string") return null;
      return { prenom: String(p.prenom || "").slice(0, 40), role: p.role, restaurant: String(p.restaurant_id || "") };
    },

    // Déconnexion : Supabase annule la session, puis l'appareil l'oublie (même hors ligne)
    async seDeconnecter() {
      const s = lire();
      oublier();
      if (s) await appel("/auth/v1/logout", { methode: "POST", jeton: s.access_token }).catch(() => {});
    },
  };
}
