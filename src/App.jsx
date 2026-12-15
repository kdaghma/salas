// Assemblage de l'appli : écrans d'accueil tant que personne n'est connecté, puis le service.
import { useEffect } from "react";
import { tableExiste } from "../logique.js";
import { changer, lireMagasin, useMagasin } from "./magasin.js";
import { demarrerCarnet, noter, verrouiller } from "./service.js";
import Depart from "./composants/Depart.jsx";
import BarreHaut from "./composants/BarreHaut.jsx";
import Bandeau, { DialogueJournal } from "./composants/Bandeau.jsx";
import Caisse from "./composants/Caisse.jsx";
import { Salle, Bons, Carte } from "./composants/Pages.jsx";
import Equipe from "./composants/Equipe.jsx";
import { DialogueTable, DialogueFormat, DialogueAddition } from "./composants/Fenetres.jsx";

// Verrouillage automatique (réglé par le directeur) : jamais pendant un enregistrement
let derniereActivite = Date.now();
function surveillerInactivite() {
  const activite = () => { derniereActivite = Date.now(); };
  for (const e of ["pointerdown", "keydown"]) document.addEventListener(e, activite, { capture: true, passive: true });
  const minuteur = setInterval(() => {
    const m = lireMagasin();
    const delai = m.equipe.reglages.verrouillageMinutes;
    if (!m.moi || !delai || m.enregistrement) return;
    if (Date.now() - derniereActivite > delai * 60000) {
      noter("verrouillage_auto", `après ${delai} minutes sans utilisation`);
      verrouiller();
    }
  }, 15000);
  return () => {
    clearInterval(minuteur);
    for (const e of ["pointerdown", "keydown"]) document.removeEventListener(e, activite, { capture: true });
  };
}

export default function App() {
  const m = useMagasin();

  useEffect(() => { demarrerCarnet(); }, []);
  useEffect(surveillerInactivite, []);
  useEffect(() => { if (m.moi) derniereActivite = Date.now(); }, [m.moi]);
  // La table affichée a été fermée (ici ou sur un autre téléphone) : on ne l'affiche plus
  useEffect(() => {
    if (m.tableCourante && !tableExiste(m.etat, m.tableCourante)) changer({ tableCourante: null });
  }, [m.etat, m.tableCourante]);

  if (!m.moi) return <Depart />;

  let vue;
  switch (m.vue) {
    case "service": vue = <Caisse />; break;
    case "salle": vue = <Salle />; break;
    case "bar": vue = <Bons destination="bar" />; break;
    case "cuisine": vue = <Bons destination="cuisine" />; break;
    case "carte": vue = <Carte />; break;
    case "equipe": vue = <Equipe />; break;
    default:
      vue = <section className="page"><p className="vide">Ce type de poste n'a accès à aucun écran.<br />Demandez au directeur de régler ses droits.</p></section>;
  }

  return (
    <>
      <BarreHaut />
      <Bandeau />
      <main>{vue}</main>
      <DialogueTable />
      <DialogueFormat />
      <DialogueAddition />
      <DialogueJournal />
    </>
  );
}
