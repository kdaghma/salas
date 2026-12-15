// Ticket de la table affichée : lignes, total, boutons (envoyer, addition, fermer), micro.
import { useEffect, useState } from "react";
import { useMagasin } from "../magasin.js";
import { autorise, tableActuelle, appliquerEtAnnoncer, executer, refuser } from "../service.js";
import { ouvrirChoixTable, ouvrirDialogue } from "../interface.js";
import { grouper, heure, montant, pluriel, classes, produitDe, totalLignes } from "../outils.js";
import { IconeChevron, IconeAjout, IconeX } from "./Icones.jsx";
import Micro from "./Micro.jsx";

// Second appui pour confirmer (jamais de fenêtre « confirm », bloquante sur iPhone) : 4 s pour confirmer
function useSecondAppui() {
  const [demande, setDemande] = useState(null);
  useEffect(() => {
    if (demande == null) return undefined;
    const t = setTimeout(() => setDemande(null), 4000);
    return () => clearTimeout(t);
  }, [demande]);
  return [demande, setDemande];
}

function Ligne({ groupe: { ligne: l, quantite }, envoye }) {
  const m = useMagasin();
  const p = produitDe(m.etat, l.produitId);
  const details = [l.format, ...(l.modificateurs || [])].filter(Boolean).join(" · ");
  return (
    <div className={classes("tl", envoye && "envoye", l.alerte && "alerte")}>
      <span className="q num">{quantite}</span>
      <div>
        <div className="nom">{l.nom}</div>
        {details && <div className="detail">{details}</div>}
        {l.aPreciser && autorise("commander", m) && (
          <button className="preciser" type="button" onClick={() => ouvrirDialogue("format", { produitId: l.produitId })}>
            Préciser : {p?.formats.join(" ou ") || "format"}
          </button>
        )}
        {l.alerte && <div className="detail alerte">Allergène : {l.alerte.join(", ")}{l.confirme ? " · vérifié" : ""}</div>}
      </div>
      <span className="prix num">{p?.prix != null ? montant(p.prix * quantite) : ""}</span>
      {autorise("annuler", m)
        ? <button className="suppr" type="button" aria-label={`Annuler ${l.nom}`} onClick={() => appliquerEtAnnoncer([{ type: "annuler", table: m.tableCourante, produit_id: l.produitId }])}><IconeX /></button>
        : <span />}
    </div>
  );
}

export default function Ticket() {
  const m = useMagasin();
  const t = tableActuelle(m);
  const [fermeture, setFermeture] = useSecondAppui();
  const [annulation, setAnnulation] = useSecondAppui();
  const peut = (d) => autorise(d, m);

  let corps;
  let detail;
  let actions = [];
  let total = 0;

  if (!t) {
    corps = <div className="pt-vide"><b>Aucune table sélectionnée</b><span>Touchez ou dites : « Table 52, 4 personnes »</span></div>;
    detail = "Touchez ou dites : « Table 52, 4 personnes »";
    if (peut("commander")) actions = [<button key="ouvrir" className="principal" type="button" onClick={ouvrirChoixTable}>Ouvrir une table</button>];
  } else {
    const toutes = [...t.enAttente, ...t.envoyees];
    corps = toutes.length ? (
      <>
        {t.enAttente.length > 0 && <><div className="groupe">À envoyer</div>{grouper(t.enAttente).map((g) => <Ligne key={g.cle} groupe={g} envoye={false} />)}</>}
        {t.envoyees.length > 0 && <><div className="groupe">Envoyé</div>{grouper(t.envoyees).map((g) => <Ligne key={g.cle} groupe={g} envoye />)}</>}
      </>
    ) : <div className="pt-vide"><b>Pas encore de commande</b><span>Touchez un produit ou parlez.</span></div>;

    const articles = toutes.reduce((s, l) => s + l.quantite, 0);
    total = totalLignes(m.etat, toutes);
    const confirmerAnnulation = annulation === t.numero;
    detail = !articles ? "" : (
      <>
        {pluriel(articles, "article")}
        {peut("annuler_tout") && <> · <button type="button" className={classes("tout-annuler", confirmerAnnulation && "confirmer")} onClick={() => {
          if (!confirmerAnnulation) { setAnnulation(t.numero); return; }
          setAnnulation(null);
          appliquerEtAnnoncer([{ type: "annuler_tout", table: t.numero }]);
        }}>{confirmerAnnulation ? "Confirmer : tout annuler" : "Tout annuler"}</button></>}
      </>
    );

    const nbAEnvoyer = t.enAttente.reduce((s, l) => s + l.quantite, 0);
    const aConfirmer = t.enAttente.some((l) => l.alerte && !l.confirme);
    const confirmerFermeture = fermeture === t.numero;
    if (peut("fermer_table")) {
      actions.push(<button key="fermer" type="button" className={confirmerFermeture ? "danger" : ""} onClick={() => {
        if (!autorise("fermer_table")) { refuser("fermer_table"); return; }
        if (!confirmerFermeture) { setFermeture(t.numero); return; }
        setFermeture(null);
        executer({ type: "fermer", table: t.numero }, { manuel: true });
      }}>{confirmerFermeture ? "Confirmer la fermeture" : "Fermer la table"}</button>);
    }
    if (peut("encaisser") && t.envoyees.length) actions.push(<button key="addition" type="button" onClick={() => ouvrirDialogue("addition")}>Addition</button>);
    if (aConfirmer && peut("confirmer_allergie")) {
      actions.push(<button key="confirmer" type="button" className="danger" onClick={() => appliquerEtAnnoncer([{ type: "envoyer", table: t.numero, confirmer: true }])}>Allergie vérifiée</button>);
    }
    if (peut("envoyer")) {
      actions.push(<button key="envoyer" type="button" className="principal" disabled={!nbAEnvoyer} onClick={() => appliquerEtAnnoncer([{ type: "envoyer", table: t.numero }])}>
        Envoyer{nbAEnvoyer ? ` (${nbAEnvoyer})` : ""}
      </button>);
    }
  }

  return (
    <aside className="panneau-ticket">
      <div className="pt-carte">
        <div className="pt-tete">
          <button id="choix-table" type="button" onClick={ouvrirChoixTable}>
            <span>{t ? `Table ${t.numero}` : "Choisir une table"}</span>
            <IconeChevron />
          </button>
          <span className="pt-meta num">{t ? [t.couverts ? pluriel(t.couverts, "couvert") : "", heure(t.ouverteA)].filter(Boolean).join(" · ") : ""}</span>
          <button className="btn-contour" type="button" hidden={Boolean(t) || !peut("commander")} onClick={ouvrirChoixTable}>
            <IconeAjout />
            Ouvrir une table
          </button>
        </div>
        <div className="pt-allergies" hidden={!t?.allergies.length}>
          Allergies {t?.allergies.map((a) => <span key={a} className="tag">{a}</span>)}
        </div>
        <div className="pt-corps">{corps}</div>
      </div>

      <div className="pt-bas">
        <div className="pt-pied">
          <div className="pt-total">
            <strong className="num">Total : <span>{montant(total)} €</span></strong>
            <span>{detail}</span>
          </div>
          <div className="pt-actions" hidden={!actions.length}>{actions}</div>
        </div>
        <Micro />
      </div>
    </aside>
  );
}
