// Écran Service : catégories (rail), produits (liste ou tuiles), ticket de la table, micro.
import { changer, useMagasin } from "../magasin.js";
import { autorise, tableActuelle, appliquerEtAnnoncer, refuser, allerA } from "../service.js";
import { ajouterProduit } from "../interface.js";
import { categories, teinte, montant, pluriel, classes, produitDe } from "../outils.js";
import { IconeMoins, IconePlus, IconeTuiles, IconeListe } from "./Icones.jsx";
import Ticket from "./Ticket.jsx";

export default function Caisse() {
  const m = useMagasin();
  const cats = categories(m.etat);
  const active = cats.includes(m.categorieActive) ? m.categorieActive : cats[0] || null;

  return (
    <section id="vue-service" className="caisse">
      <aside className="rail">
        {cats.map((c) => (
          <button key={c} type="button" className={classes(teinte(m.etat, c), c === active && "actif")} onClick={() => changer({ categorieActive: c })}>
            <span className="pastille" />{c}
            {c === active ? <> <span className="nb num">({m.etat.produits.filter((p) => p.categorie === c).length})</span></> : null}
          </button>
        ))}
      </aside>
      <Produits categorie={active} />
      <Ticket />
    </section>
  );
}

function Produits({ categorie }) {
  const m = useMagasin();
  const { etat, affichage } = m;

  if (!etat.produits.length) {
    return (
      <div className="zone-produits">
        <div className="titre"><div className="titre-cat"><h2>Carte</h2><span /></div></div>
        <div className="tuiles">
          <div className="vide pleine">
            Aucune carte chargée.
            {autorise("carte", m) && <><br /><br /><button className="btn" type="button" onClick={() => allerA("carte")}>Importer la carte</button></>}
          </div>
        </div>
      </div>
    );
  }

  const t = tableActuelle(m);
  const allergies = t?.allergies || [];
  const produits = etat.produits.filter((p) => p.categorie === categorie);
  // Quantité encore à envoyer, par produit, pour la table affichée (boutons − et +)
  const enAttente = (id) => (t ? t.enAttente.filter((l) => l.produitId === id).reduce((s, l) => s + l.quantite, 0) : 0);
  const peutAjouter = autorise("commander", m);
  const peutRetirer = autorise("annuler", m);
  const liste = affichage === "liste";

  const moins = (e, p) => {
    e.stopPropagation();
    if (!autorise("annuler")) { refuser("annuler"); return; }
    appliquerEtAnnoncer([{ type: "annuler", table: m.tableCourante, produit_id: p.id, unite: true }]);
  };
  const plus = (e, p) => { e.stopPropagation(); ajouterProduit(produitDe(etat, p.id)); };

  return (
    <div className="zone-produits">
      <div className="titre">
        <div className="titre-cat"><h2>{categorie}</h2><span>{pluriel(produits.length, "produit")}</span></div>
        <div className="bascule-vue" role="group" aria-label="Affichage des produits">
          <button type="button" className={affichage === "tuiles" ? "actif" : ""} aria-label="Tuiles" onClick={() => changer({ affichage: "tuiles" })}><IconeTuiles /></button>
          <button type="button" className={liste ? "actif" : ""} aria-label="Liste" onClick={() => changer({ affichage: "liste" })}><IconeListe /></button>
        </div>
      </div>
      <div className={classes("tuiles", liste && "en-liste")} id="tuiles">
        {produits.map((p) => {
          const epuise = etat.epuises.includes(p.id);
          const conflit = p.allergenes.filter((a) => allergies.includes(a));
          const etiquette = epuise
            ? <span className="etiquette">Épuisé</span>
            : conflit.length ? <span className="etiquette alerte">{conflit.join(", ")}</span> : null;
          const q = enAttente(p.id);
          const prix = p.prix != null ? `${montant(p.prix)} €` : "";
          const formats = p.formats.length > 1 ? <span className="formats">{p.formats.join(" · ")}</span> : null;
          const pas = (
            <span className="pas">
              {peutRetirer && <button type="button" aria-label={`Retirer un ${p.nom}`} onClick={(e) => moins(e, p)}><IconeMoins /></button>}
              <span className="num">{q}</span>
              {peutAjouter && <button type="button" aria-label={`Ajouter un ${p.nom}`} onClick={(e) => plus(e, p)}><IconePlus /></button>}
            </span>
          );
          // Une div (et non un bouton) : elle contient les boutons − et +, et un bouton ne peut pas en contenir d'autres
          const proprietes = {
            className: classes("tuile", teinte(etat, p.categorie), epuise && "epuise", q && "choisi"),
            role: "button", tabIndex: 0,
            onClick: () => ajouterProduit(p),
            onKeyDown: (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); ajouterProduit(p); } },
          };
          if (liste) {
            return (
              <div key={p.id} {...proprietes}>
                <span className="lp-texte">
                  <span className="nom">{p.nom}{etiquette}</span>
                  <span className="pied num">{p.id}{q && prix ? <><i>|</i><b>{prix}</b></> : null}{formats}</span>
                </span>
                <span className="lp-fin">{q ? pas : <b className="num">{prix}</b>}</span>
              </div>
            );
          }
          return (
            <div key={p.id} {...proprietes}>
              {etiquette}
              {q ? <span className="badge num">{q}</span> : null}
              <span className="nom">{p.nom}{formats}</span>
              <span className="pied num"><span>{p.id}</span><b>{montant(p.prix)}</b></span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
