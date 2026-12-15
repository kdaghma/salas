// Barre du haut : marque et état du carnet commun, onglets, oreillette, horloge, utilisateur.
import { useEffect, useState } from "react";
import { vuesAutorisees } from "../../comptes.js";
import { changer, useMagasin } from "../magasin.js";
import { allerA, roleActuel, verrouiller } from "../service.js";
import { classes } from "../outils.js";
import { IconeCadenas, IconeOreillette } from "./Icones.jsx";

const ONGLETS = [["service", "Service"], ["salle", "Salle"], ["bar", "Bar"], ["cuisine", "Cuisine"], ["carte", "Carte"], ["equipe", "Équipe"]];

// Ce que dit la petite pastille sous le nom de l'appli
const CONNEXIONS = {
  local: ["Sur cet appareil", "Carnet commun non branché : les données restent sur ce téléphone."],
  "en-ligne": ["Service partagé", "Carnet commun : tous les téléphones voient le même service."],
  "hors-ligne": ["Hors ligne", "Pas de réseau : les actions sont gardées et partiront au retour du réseau."],
};

function Horloge() {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 1000); return () => clearInterval(t); }, []);
  return <span id="horloge" className="num">{maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>;
}

export default function BarreHaut() {
  const m = useMagasin();
  const role = roleActuel(m);
  const vues = vuesAutorisees(role);
  const [libelle, explication] = CONNEXIONS[m.connexion] || CONNEXIONS.local;
  const enAttente = m.attente.length;
  const compteur = (destination) => m.etat.tickets.filter((t) => t.destination === destination && t.statut !== "pret").length;
  const initiales = m.moi.nom.split(/\s+/).map((x) => x[0] || "").join("").slice(0, 2).toUpperCase();

  return (
    <header className="topbar">
      <div className="marque">
        <b>Assistant de salle</b>
        <small title={explication}>
          <span className={classes("pastille-service", m.connexion)} />
          {libelle}{m.connexion === "hors-ligne" && enAttente ? ` · ${enAttente} en attente` : ""}
        </small>
      </div>
      <nav id="onglets">
        {ONGLETS.filter(([id]) => vues.includes(id)).map(([id, nom]) => {
          const n = id === "bar" || id === "cuisine" ? compteur(id) : 0;
          return (
            <button key={id} type="button" className={m.vue === id ? "actif" : ""} onClick={() => allerA(id)}>
              {nom}{n ? <span className="compteur num">{n}</span> : null}
            </button>
          );
        })}
      </nav>
      <div className="tb-droite">
        <label className="oreillette" title="Faire parler l'oreillette">
          <input type="checkbox" checked={m.voix} onChange={(e) => changer({ voix: e.target.checked })} />
          <IconeOreillette />
          <span>Oreillette</span>
        </label>
        <Horloge />
        <button className="utilisateur" type="button" title="Verrouiller et changer d'utilisateur" onClick={verrouiller}>
          <i className="initiales" aria-hidden="true">{initiales}</i>
          <span><b>{m.moi.nom}</b><small>{role?.nom || ""}</small></span>
          <IconeCadenas />
        </button>
      </div>
    </header>
  );
}
