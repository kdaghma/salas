// Enchaînements de l'interface (fenêtres, choix de table, ajout de produit).
// Une seule fenêtre ouverte à la fois : m.dialogue = { nom, donnees } ou null.
import { changer, lireMagasin } from "./magasin.js";
import { autorise, refuser, tableActuelle, appliquerEtAnnoncer } from "./service.js";

let produitEnSuspens = null; // produit touché avant d'avoir choisi une table

export const ouvrirDialogue = (nom, donnees = null) => changer({ dialogue: { nom, donnees } });
// Ne ferme que si c'est bien cette fenêtre qui est ouverte (une autre a pu prendre sa place)
export const fermerDialogue = (nom) => changer((m) => (m.dialogue?.nom === nom ? { dialogue: null } : {}));

export function ouvrirChoixTable() { ouvrirDialogue("table"); }
export function oublierProduitEnSuspens() { produitEnSuspens = null; }

export function ajouterProduit(p, format) {
  if (!p) return;
  if (!autorise("commander")) { refuser("commander"); return; }
  if (!tableActuelle()) { produitEnSuspens = p; ouvrirChoixTable(); return; }
  const m = lireMagasin();
  if (!format && p.formats.length > 1 && !m.etat.epuises.includes(p.id)) { ouvrirDialogue("format", { produitId: p.id }); return; }
  appliquerEtAnnoncer([{ type: "commande", table: m.tableCourante, lignes: [{ produit_id: p.id, quantite: 1, format }] }]);
}

export function tableChoisie(numero) {
  const enSuspens = produitEnSuspens;
  produitEnSuspens = null;
  changer({ tableCourante: numero, dialogue: null });
  if (enSuspens) ajouterProduit(enSuspens);
}
