// Écrans Salle, Bar, Cuisine et Carte.
import { useEffect, useState } from "react";
import { statistiques, exportCSV } from "../../logique.js";
import { DIRECTEUR } from "../../comptes.js";
import { changer, lireMagasin, useMagasin } from "../magasin.js";
import { autorise, roleActuel, refuser, executer, appliquerEtAnnoncer, chargerCarte, nouveauService, allerA } from "../service.js";
import { heure, montant, pluriel, classes, totalLignes } from "../outils.js";

const TAILLE_MAX_CSV = 1024 * 1024; // 1 Mo

// ---------- Salle ----------
export function Salle() {
  const m = useMagasin();
  const { etat } = m;
  const tables = Object.values(etat.tables).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
  const couverts = tables.reduce((s, t) => s + (t.couverts || 0), 0);
  const encaisse = autorise("encaisser", m) && etat.encaissements.length ? `Encaissé ${montant(statistiques(etat).ca)} €` : "";
  const resume = [tables.length ? `${pluriel(tables.length, "table")} · ${pluriel(couverts, "couvert")}` : "", encaisse].filter(Boolean).join(" · ");

  return (
    <section className="page">
      <div className="titre"><h2>Salle</h2><span>{resume}</span></div>
      <div className="tables">
        {tables.length ? tables.map((t) => {
          const toutes = [...t.enAttente, ...t.envoyees];
          const total = totalLignes(etat, toutes);
          const enCours = etat.tickets.filter((b) => b.table === t.numero && b.statut !== "pret").length;
          const etats = [];
          if (t.allergies.length) etats.push(["alerte", t.allergies.join(", ")]);
          if (t.enAttente.length) etats.push(["attente", `${pluriel(t.enAttente.length, "ligne")} à envoyer`]);
          if (enCours) etats.push(["", `${pluriel(enCours, "bon")} en préparation`]);
          else if (t.envoyees.length) etats.push(["ok", "Servie"]);
          if (!etats.length) etats.push(["", "Pas de commande"]);
          return (
            <button key={t.numero} className="carte-table" type="button" onClick={() => { changer({ tableCourante: t.numero }); allerA("service"); }}>
              <div className="haut"><span className="numero">{t.numero}</span><span className="info num">{total ? montant(total) + " €" : ""}</span></div>
              <div className="info num">{t.couverts ? pluriel(t.couverts, "couvert") + " · " : ""}depuis {heure(t.ouverteA)}{t.serveur ? ` · ${t.serveur}` : ""}</div>
              <div className="bas">{etats.map(([c, texte]) => <span key={texte} className={classes("etat", c)}><span className="point" />{texte}</span>)}</div>
            </button>
          );
        }) : <p className="vide pleine">Aucune table ouverte. Dites « table 52, 4 personnes ».</p>}
      </div>
    </section>
  );
}

// ---------- Bar et cuisine ----------
export function Bons({ destination }) {
  const m = useMagasin();
  // Les minutes d'attente avancent toutes seules
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  const bons = m.etat.tickets
    .filter((t) => t.destination === destination)
    .sort((a, b) => (a.statut === b.statut ? a.heure.localeCompare(b.heure) : a.statut === "pret" ? 1 : -1));
  const aFaire = bons.filter((b) => b.statut !== "pret").length;
  const droit = "bons_" + destination;
  const peutMarquer = autorise(droit, m);

  return (
    <section className="page">
      <div className="titre"><h2>{destination === "bar" ? "Bar" : "Cuisine"}</h2><span>{bons.length ? `${aFaire} à préparer` : ""}</span></div>
      <div className="bons">
        {bons.length ? bons.map((t) => {
          const minutes = Math.floor((Date.now() - new Date(t.heure)) / 60000);
          const pret = t.statut === "pret";
          return (
            <article key={t.id} className={classes("bon", pret && "pret")}>
              <header><strong>Table {t.table}</strong><span className={classes("num", !pret && minutes >= 15 && "tard")}>{heure(t.heure)}{pret ? "" : ` · ${minutes} min`}</span></header>
              <ul>{t.lignes.map((l) => {
                const details = [l.format, ...(l.modificateurs || [])].filter(Boolean).join(" · ");
                return (
                  <li key={l.id}><span className="q num">{l.quantite}</span><span>{l.nom}
                    {details && <span className="detail">{details}</span>}
                    {l.alerte && <span className="detail alerte">Allergène : {l.alerte.join(", ")}</span>}</span></li>
                );
              })}</ul>
              {pret ? <div className="pret-le num">Prêt à {heure(t.pretA)}</div>
                : peutMarquer ? <button className="pret-btn" type="button" onClick={() => {
                  if (!autorise(droit)) { refuser(droit); return; }
                  executer({ type: "pret", ticket: t.id });
                }}>Prêt</button> : null}
            </article>
          );
        }) : <p className="vide pleine">Aucun bon pour le moment.</p>}
      </div>
    </section>
  );
}

// ---------- Export du service (journal et encaissements, pour un tableur) ----------
export function exporter() {
  if (!autorise("carte") && roleActuel()?.id !== DIRECTEUR) { refuser("carte"); return; }
  const url = URL.createObjectURL(new Blob([exportCSV(lireMagasin().etat)], { type: "text/csv;charset=utf-8" }));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `service-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Carte ----------
export function Carte() {
  const m = useMagasin();
  const { etat } = m;
  const [erreurs, setErreurs] = useState("");
  const [confirmer, setConfirmer] = useState(false);
  const ruptures = autorise("ruptures", m);

  const importer = (texte) => setErreurs(chargerCarte(texte).slice(0, 10).join(" · "));
  const fichier = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > TAILLE_MAX_CSV) { setErreurs("Fichier trop gros (1 Mo au maximum)."); return; }
    importer(await f.text());
  };
  const exemple = async () => importer(await (await fetch("/carte-exemple.csv")).text());
  const reinit = async () => {
    if (!autorise("carte")) { refuser("carte"); return; }
    if (!confirmer) { setConfirmer(true); setTimeout(() => setConfirmer(false), 4000); return; }
    setConfirmer(false);
    await nouveauService();
  };

  return (
    <section className="page">
      <div className="titre"><h2>Carte</h2><span>{etat.produits.length ? pluriel(etat.produits.length, "produit") : ""}</span></div>
      {autorise("carte", m) && (
        <div className="bloc">
          <p>Fichier CSV : id ; nom ; categorie ; prix ; destination ; allergenes ; formats</p>
          <div className="actions">
            <label className="btn principal">Importer un fichier CSV<input type="file" accept=".csv,text/csv" hidden onChange={fichier} /></label>
            <button className="btn" type="button" onClick={exemple}>Charger la carte d'exemple</button>
            <button className="btn" type="button" onClick={exporter}>Exporter le service (CSV)</button>
            <button className="btn danger" type="button" onClick={reinit}>{confirmer ? "Confirmer : nouveau service (exportez avant)" : "Nouveau service"}</button>
          </div>
          <p className="erreurs">{erreurs}</p>
        </div>
      )}
      <table className="liste-produits">
        <tbody>
          {etat.produits.length ? (
            <>
              <tr><th>Produit</th><th className="masquable">Catégorie</th><th className="masquable">Allergènes</th><th className="droite">Prix</th><th /></tr>
              {etat.produits.map((p) => {
                const epuise = etat.epuises.includes(p.id);
                return (
                  <tr key={p.id} className={epuise ? "epuise" : ""}>
                    <td><div className="nom">{p.nom}</div><div className="ref">{[p.id, ...p.formats].join(" · ")}</div></td>
                    <td className="masquable doux">{p.categorie}</td>
                    <td className="masquable doux">{p.allergenes.join(", ") || "—"}</td>
                    <td className="droite num">{p.prix != null ? montant(p.prix) + " €" : ""}</td>
                    <td className="droite">{ruptures
                      ? <button className={classes("btn petit", epuise && "principal")} type="button" onClick={() => appliquerEtAnnoncer([{ type: epuise ? "reappro" : "rupture", produit_id: p.id }])}>{epuise ? "Remettre en vente" : "Épuisé"}</button>
                      : epuise ? <span className="doux">Épuisé</span> : null}</td>
                  </tr>
                );
              })}
            </>
          ) : <tr><td className="vide">Aucune carte chargée.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
