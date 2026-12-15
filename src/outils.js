// Petits outils d'affichage (aucun état). React échappe tout texte affiché : pas besoin de esc().
export const heure = (iso) => (iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
export const montant = (n) => (n == null ? "" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
export const minutes = (n) => (n == null ? "—" : `${n} min`);
export const classes = (...liste) => liste.filter(Boolean).join(" ");

// Teintes sourdes, une par catégorie, dans l'ordre de la carte : classes .t0 à .t9 de styles.css
const NB_TEINTES = 10;
export const categories = (etat) => [...new Set(etat.produits.map((p) => p.categorie))];
export const teinte = (etat, categorie) => "t" + (Math.max(0, categories(etat).indexOf(categorie)) % NB_TEINTES);

export const produitDe = (etat, id) => etat.produits.find((p) => p.id === id);

// Regroupe les lignes identiques : « Café » + « Café » = « 2 Café »
export function grouper(lignes) {
  const groupes = [];
  for (const l of lignes) {
    const cle = [l.produitId, l.format, (l.modificateurs || []).join(","), (l.alerte || []).join(","), l.aPreciser, l.confirme].join("|");
    const g = groupes.find((x) => x.cle === cle);
    if (g) g.quantite += l.quantite;
    else groupes.push({ cle, ligne: l, quantite: l.quantite });
  }
  return groupes;
}

export const totalLignes = (etat, lignes) => lignes.reduce((s, l) => s + (produitDe(etat, l.produitId)?.prix || 0) * l.quantite, 0);
