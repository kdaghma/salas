// Bandeau : dernier message du service. Un appui ouvre le journal complet.
import { useMagasin } from "../magasin.js";
import { ouvrirDialogue, fermerDialogue } from "../interface.js";
import { heure, classes } from "../outils.js";
import Dialogue, { TeteDialogue } from "./Dialogue.jsx";

export default function Bandeau() {
  const { fil } = useMagasin();
  const dernier = fil[0];
  return (
    <button className={classes("bandeau", dernier?.type === "message" && "p" + dernier.priorite)} id="bandeau" type="button" onClick={() => ouvrirDialogue("journal")}>
      <span className="point" />
      {dernier ? (
        <>
          <span className="texte">{dernier.texte}</span>
          <span className="num">{heure(dernier.heure)}</span>
          <span className="lien">Journal</span>
        </>
      ) : <span className="texte">Prêt pour le service</span>}
    </button>
  );
}

export function DialogueJournal() {
  const { fil, dialogue } = useMagasin();
  const fermer = () => fermerDialogue("journal");
  return (
    <Dialogue ouvert={dialogue?.nom === "journal"} surFermer={fermer}>
      <TeteDialogue titre="Journal du service" surFermer={fermer} />
      <ul className="journal">
        {fil.length ? fil.slice(0, 60).map((f, i) => {
          const c = f.type === "entendu" ? "entendu" : "p" + f.priorite;
          return (
            <li key={i}>
              <span className="heure num">{heure(f.heure)}</span>
              <span className={classes("point", c)} />
              <span className={c}>{f.texte}</span>
            </li>
          );
        }) : <li className="vide">Rien pour le moment.</li>}
      </ul>
    </Dialogue>
  );
}
