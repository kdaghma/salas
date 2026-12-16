// Carnet commun : accès à Supabase et règles du « directeur » côté serveur.
// Vercel ignore les fichiers qui commencent par « _ » : celui-ci n'est pas une adresse publique.
//
// Le téléphone ne parle jamais directement à la base : il envoie une opération à /api/carnet.
// Ici, le serveur relit le carnet, applique les VRAIES règles (logique.js), puis écrit le résultat
// en une seule transaction. Si quelqu'un a écrit entre-temps (conflit de version), il recommence.
import { nettoyer } from "./comprendre.js";
import { appliquerOperation, migrerEtat, produitsPropres, numeroTableValide, MODES_PAIEMENT } from "../logique.js";

export const RESTAURANT_DEFAUT = "principal";
const FORMAT_ACTION = /^[A-Za-z0-9-]{8,64}$/;
const FORMAT_APPAREIL = /^[A-Za-z0-9-]{1,40}$/;
const FORMAT_SERVICE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMAT_TICKET = /^T\d{1,9}$/;
const TOUT = Number.MAX_SAFE_INTEGER; // « depuis la fin » : le serveur ne veut que l'état, pas l'historique
const ESSAIS = 8;
// Entre deux essais : petite attente au hasard, pour que deux téléphones ne se gênent pas en boucle
const patienter = (essai) => new Promise((r) => setTimeout(r, Math.random() * 15 * (essai + 1)));

const entier = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);

// Clé « publique » donnée au téléphone pour le temps réel : jamais une clé secrète par erreur
function clePublique(cle, secrete) {
  if (!cle || cle === secrete || cle.startsWith("sb_secret")) return "";
  if (cle.startsWith("eyJ")) {
    try {
      const charge = JSON.parse(Buffer.from(cle.split(".")[1], "base64url").toString("utf8"));
      if (charge.role !== "anon") return "";
    } catch { return ""; }
  }
  return cle;
}

// null si le carnet n'est pas configuré dans Vercel : l'appli reste alors sur chaque téléphone
export function configCarnet(env = process.env) {
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const cle = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url) || !cle) return null;
  const restaurant = /^[a-z0-9-]{1,40}$/.test(env.CARNET_RESTAURANT || "") ? env.CARNET_RESTAURANT : RESTAURANT_DEFAUT;
  return { url, cle, restaurant, publique: clePublique(String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "").trim(), cle) };
}

// Pour la page de connexion (login.html) : adresse Supabase + clé PUBLIQUE seulement.
// null si l'une manque, ou si la « clé publique » est en réalité une clé secrète collée par erreur.
export function configPublique(env = process.env) {
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const secrete = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const cle = clePublique(String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || "").trim(), secrete);
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url) || !cle) return null;
  return { url, cle };
}

// Appels aux fonctions SQL de supabase/migrations/ (API REST de Supabase, sans bibliothèque)
export function creerBase(config, fetcher = fetch) {
  const entetes = {
    "Content-Type": "application/json",
    apikey: config.cle,
    // Les nouvelles clés (sb_secret_…) ne vont que dans « apikey » ; les anciennes (JWT) aussi en Bearer
    ...(config.cle.startsWith("sb_") ? {} : { Authorization: `Bearer ${config.cle}` }),
  };
  const rpc = async (nom, args) => {
    const rep = await fetcher(`${config.url}/rest/v1/rpc/${nom}`, { method: "POST", headers: entetes, body: JSON.stringify(args) });
    if (!rep.ok) {
      // Le détail reste dans les journaux Vercel, jamais envoyé au téléphone
      const detail = await rep.text().catch(() => "");
      throw new Error(`Supabase ${nom} ${rep.status} : ${detail.slice(0, 300)}`);
    }
    return rep.json();
  };
  return {
    lire: (d) => rpc("carnet_lire", {
      p_restaurant: config.restaurant, p_service: d.service, p_evenement: d.evenement,
      p_encaissement: d.encaissement, p_message: d.message, p_carte_version: d.carteVersion,
    }),
    appliquer: (a) => rpc("carnet_appliquer", {
      p_service: a.service, p_version: a.version, p_etat: a.etat, p_journal: a.journal, p_encaissements: a.encaissements,
      p_messages: a.messages, p_action_id: a.actionId, p_appareil: a.appareil, p_carte: a.carte,
    }),
    nouveauService: () => rpc("carnet_nouveau_service", { p_restaurant: config.restaurant }),
  };
}

// Une opération venue d'un téléphone : on ne garde que des champs connus, du bon type, bornés.
// null = opération refusée.
export function operationPropre(op) {
  if (!op || typeof op !== "object") return null;
  switch (op.type) {
    case "actions": {
      if (!Array.isArray(op.actions)) return null;
      const actions = op.actions.slice(0, 10).flatMap((brute) => {
        const [a] = nettoyer([brute]);
        if (a.type === "inconnu") return [];
        // Bouton « − » de l'écran : seul champ ajouté aux actions de l'IA
        if (a.type === "annuler" && brute.unite === true) a.unite = true;
        return [a];
      });
      return actions.length ? { type: "actions", actions } : null;
    }
    case "pret":
      return typeof op.ticket === "string" && FORMAT_TICKET.test(op.ticket) ? { type: "pret", ticket: op.ticket } : null;
    case "encaisser":
      return numeroTableValide(op.table) && typeof op.mode === "string" && Object.hasOwn(MODES_PAIEMENT, op.mode)
        ? { type: "encaisser", table: op.table, mode: op.mode } : null;
    case "fermer":
      return numeroTableValide(op.table) ? { type: "fermer", table: op.table } : null;
    case "carte": {
      const produits = produitsPropres(op.produits);
      return produits.length ? { type: "carte", produits } : null;
    }
    default:
      return null;
  }
}

const nomAuteur = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 60) || null : null);

// Traite une demande déjà authentifiée. Renvoie [statut HTTP, réponse].
export async function traiterCarnet(corps, { base, config, maintenant = () => new Date().toISOString() }) {
  if (!corps || typeof corps !== "object") return [400, { erreur: "Demande invalide" }];

  if (corps.op === "lire") {
    const d = corps.depuis && typeof corps.depuis === "object" ? corps.depuis : {};
    const r = await base.lire({
      service: typeof corps.service === "string" && FORMAT_SERVICE.test(corps.service) ? corps.service : null,
      evenement: entier(d.evenement), encaissement: entier(d.encaissement), message: entier(d.message),
      carteVersion: Number.isSafeInteger(corps.carte_version) ? corps.carte_version : -1,
    });
    return [200, {
      actif: true,
      service: r.service, version: r.version, ouvert_a: r.ouvert_a, etat: r.etat,
      carte_version: r.carte_version, carte: r.carte, journal: r.journal, encaissements: r.encaissements, messages: r.messages,
      canal: r.canal,
      // Seulement l'adresse et la clé publique : la clé secrète ne quitte jamais Vercel
      temps_reel: config.publique ? { url: config.url, cle: config.publique } : null,
    }];
  }

  if (corps.op === "agir") {
    const actionId = typeof corps.action_id === "string" && FORMAT_ACTION.test(corps.action_id) ? corps.action_id : null;
    const appareil = typeof corps.appareil === "string" && FORMAT_APPAREIL.test(corps.appareil) ? corps.appareil : null;
    const op = operationPropre(corps.operation);
    if (!actionId || !appareil || !op) return [400, { erreur: "Opération refusée" }];
    const auteur = nomAuteur(corps.auteur);

    for (let essai = 0; essai < ESSAIS; essai++) {
      const l = await base.lire({ service: null, evenement: TOUT, encaissement: TOUT, message: TOUT, carteVersion: -1 });
      const avant = migrerEtat({ ...(l.etat || {}), produits: Array.isArray(l.carte) ? l.carte : [], journal: [], encaissements: [] });
      const r = appliquerOperation(avant, op, maintenant(), auteur);
      const { tables, tickets, epuises, compteur } = r.etat;
      const e = await base.appliquer({
        service: l.service, version: l.version,
        etat: { tables, tickets, epuises, compteur },
        journal: r.etat.journal, encaissements: r.etat.encaissements || [], messages: r.messages,
        actionId, appareil,
        carte: op.type === "carte" && r.etat.produits !== avant.produits ? r.etat.produits : null,
      });
      if (e.statut === "ok") return [200, { statut: "ok", version: e.version, messages: r.messages }];
      if (e.statut === "doublon") return [200, { statut: "doublon", version: e.version, messages: [] }];
      // conflit : quelqu'un a écrit entre-temps, on relit et on recalcule avec les règles
      await patienter(essai);
    }
    return [409, { erreur: "Trop d'écritures en même temps, réessayez" }];
  }

  if (corps.op === "nouveau_service") {
    const r = await base.nouveauService();
    return [200, { statut: "ok", service: r.service }];
  }

  return [400, { erreur: "Demande invalide" }];
}
