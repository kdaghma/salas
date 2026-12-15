// Fenêtres de la caisse : choisir ou ouvrir une table, choisir le format, addition.
import { useState } from "react";
import { totalTable, MODES_PAIEMENT, tableExiste } from "../../logique.js";
import { changer, lireMagasin, useMagasin } from "../magasin.js";
import { autorise, appliquerEtAnnoncer, executer, refuser, tableActuelle } from "../service.js";
import { fermerDialogue, tableChoisie, ajouterProduit, oublierProduitEnSuspens } from "../interface.js";
import { grouper, montant, pluriel, produitDe } from "../outils.js";
import Dialogue, { TeteDialogue } from "./Dialogue.jsx";

export function DialogueTable() {
  const m = useMagasin();
  const ouvert = m.dialogue?.nom === "table";
  const fermer = () => { oublierProduitEnSuspens(); fermerDialogue("table"); };
  const tables = Object.keys(m.etat.tables).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));

  const ouvrir = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const numero = f.elements.numero.value.trim();
    if (!numero) return;
    const couverts = parseInt(f.elements.couverts.value, 10);
    appliquerEtAnnoncer([{ type: "ouvrir_table", table: numero, couverts: couverts > 0 ? couverts : undefined }]);
    if (tableExiste(lireMagasin().etat, numero)) tableChoisie(numero);
  };

  return (
    <Dialogue ouvert={ouvert} surFermer={fermer}>
      <TeteDialogue titre="Table" surFermer={fermer} />
      <div className="dlg-corps">
        {tables.length > 0 && (
          <div>
            <p className="dlg-label">Tables ouvertes</p>
            <div className="choix">
              {tables.map((n) => <button key={n} type="button" className={n === m.tableCourante ? "actif" : ""} onClick={() => tableChoisie(n)}>{n}</button>)}
            </div>
          </div>
        )}
        {autorise("commander", m) && (
          <div>
            <p className="dlg-label">Ouvrir une table</p>
            <form className="ouvrir" onSubmit={ouvrir}>
              <input className="champ" name="numero" inputMode="numeric" placeholder="Numéro" autoComplete="off" maxLength={12} required />
              <input className="champ" name="couverts" inputMode="numeric" placeholder="Couverts" autoComplete="off" maxLength={2} />
              <button className="btn principal" type="submit">Ouvrir</button>
            </form>
          </div>
        )}
      </div>
    </Dialogue>
  );
}

export function DialogueFormat() {
  const m = useMagasin();
  const ouvert = m.dialogue?.nom === "format";
  const p = ouvert ? produitDe(m.etat, m.dialogue.donnees?.produitId) : null;
  const fermer = () => fermerDialogue("format");
  return (
    <Dialogue ouvert={ouvert && Boolean(p)} surFermer={fermer}>
      <TeteDialogue titre={p?.nom || ""} libelle="Annuler" surFermer={fermer} />
      <div className="dlg-corps">
        <div className="choix larges sans-marge">
          {p?.formats.map((f) => <button key={f} type="button" onClick={() => { fermer(); ajouterProduit(p, f); }}>{f}</button>)}
        </div>
      </div>
    </Dialogue>
  );
}

export function DialogueAddition() {
  const m = useMagasin();
  const [erreur, setErreur] = useState("");
  const t = tableActuelle(m);
  const ouvert = m.dialogue?.nom === "addition" && Boolean(t);
  const fermer = () => { setErreur(""); fermerDialogue("addition"); };
  const toutes = t ? [...t.envoyees, ...t.enAttente] : [];
  const articles = toutes.reduce((s, l) => s + l.quantite, 0);
  const bloque = Boolean(t?.enAttente.length);

  const payer = (mode) => {
    if (bloque || !Object.hasOwn(MODES_PAIEMENT, mode)) return;
    if (!autorise("encaisser")) { refuser("encaisser"); return; }
    executer({ type: "encaisser", table: t.numero, mode }, { manuel: true });
    if (!tableExiste(lireMagasin().etat, t.numero)) { changer({ tableCourante: null }); fermer(); }
    else setErreur("Encaissement refusé : voir le journal.");
  };

  return (
    <Dialogue ouvert={ouvert} surFermer={fermer}>
      <TeteDialogue titre={t ? `Addition, table ${t.numero}` : "Addition"} surFermer={fermer} />
      <div className="dlg-corps">
        <ul className="addition num">
          {grouper(toutes).map(({ cle, ligne: l, quantite }) => {
            const prix = produitDe(m.etat, l.produitId)?.prix;
            return (
              <li key={cle}>
                <span className="q">{quantite}</span>
                <span>{l.nom}{l.format && <> <span className="doux">{l.format}</span></>}</span>
                <span>{prix == null ? "—" : montant(prix * quantite)}</span>
              </li>
            );
          })}
        </ul>
        <div className="addition">
          <div className="total">
            <span className="doux">{[pluriel(articles, "article"), t?.couverts ? pluriel(t.couverts, "couvert") : ""].filter(Boolean).join(" · ")}</span>
            <strong className="num">{t ? montant(totalTable(m.etat, t.numero)) : ""} €</strong>
          </div>
        </div>
        <p className="erreurs sans-marge">{bloque ? "Des articles ne sont pas encore envoyés : envoyez-les ou annulez-les avant d'encaisser." : erreur}</p>
        <p className="dlg-label">Payé par</p>
        <div className="paiement">
          <button type="button" disabled={bloque} onClick={() => payer("carte")}>Carte</button>
          <button type="button" disabled={bloque} onClick={() => payer("especes")}>Espèces</button>
          <button type="button" disabled={bloque} onClick={() => payer("autre")}>Autre</button>
        </div>
        <p className="note">La table est fermée une fois encaissée.</p>
      </div>
    </Dialogue>
  );
}
