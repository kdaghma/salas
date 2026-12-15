// Magasin : tout l'état de l'appli en un seul endroit, lu par les composants avec useMagasin().
// Les changements passent par changer() ; ce qui doit survivre au rechargement est gardé
// dans le stockage de l'appareil (localStorage).
import { useSyncExternalStore } from "react";
import { etatInitial, migrerEtat } from "../logique.js";
import { equipeInitiale, migrerEquipe } from "../comptes.js";
import { carnetValide } from "../synchro.js";

export const lireLocal = (cle, defaut) => { try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch { return defaut; } };
export const ecrireLocal = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

// Clé du magasin -> clé du stockage (et ce qu'on y garde)
const GARDES = {
  etat: ["etat", (v) => v],
  fil: ["fil", (v) => v.slice(0, 80)],
  equipe: ["equipe", (v) => v],
  securite: ["securite", (v) => v],
  verrous: ["verrous", (v) => v],
  tableCourante: ["tableCourante", (v) => v],
  categorieActive: ["categorie", (v) => v],
  affichage: ["affichage", (v) => v],
  carnet: ["carnet", (v) => v],
  attente: ["attente", (v) => v],
  carnetConnu: ["carnetConnu", (v) => v],
};

function initial() {
  const equipe = migrerEquipe(lireLocal("equipe", null) || equipeInitiale());
  // Ancienne version : le code d'accès était rangé à part
  if (!equipe.reglages.codeServeur && lireLocal("code", "")) equipe.reglages.codeServeur = lireLocal("code", "");
  const attente = lireLocal("attente", []);
  return {
    etat: migrerEtat(lireLocal("etat", null) || etatInitial()),
    fil: lireLocal("fil", []),                    // journal affiché (messages, phrases entendues)
    equipe,
    securite: lireLocal("securite", []),          // journal de sécurité
    verrous: lireLocal("verrous", {}),            // échecs de code PIN, par compte
    tableCourante: lireLocal("tableCourante", null),
    categorieActive: lireLocal("categorie", null),
    affichage: lireLocal("affichage", null) || (matchMedia("(max-width: 860px)").matches ? "liste" : "tuiles"),
    moi: null,                                    // compte connecté (jamais gardé après rechargement)
    vue: "service",
    voix: true,
    statut: "Prêt",
    dernierePhrase: "",
    // Carnet commun : copie locale, actions pas encore envoyées, et état de la connexion
    carnet: carnetValide(lireLocal("carnet", null)),
    attente: Array.isArray(attente) ? attente : [],
    carnetConnu: lireLocal("carnetConnu", false) === true, // ce restaurant utilise le carnet commun
    connexion: "local",                           // local | en-ligne | hors-ligne
  };
}

let etat = initial();
const abonnes = new Set();

export const lireMagasin = () => etat;

// changer({ cle: valeur }) ou changer((m) => ({ cle: valeur }))
export function changer(partiel) {
  const avant = etat;
  const modifs = typeof partiel === "function" ? partiel(etat) : partiel;
  etat = { ...etat, ...modifs };
  for (const cle of Object.keys(modifs)) {
    if (Object.hasOwn(GARDES, cle) && avant[cle] !== etat[cle]) ecrireLocal(GARDES[cle][0], GARDES[cle][1](etat[cle]));
  }
  for (const f of abonnes) f();
}

const abonner = (f) => { abonnes.add(f); return () => abonnes.delete(f); };
export const useMagasin = () => useSyncExternalStore(abonner, lireMagasin);
