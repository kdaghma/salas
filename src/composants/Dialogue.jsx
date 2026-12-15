// Fenêtre native <dialog> pilotée par React : ouverte quand `ouvert` est vrai.
// Échap, le bouton Fermer ou un clic sur le fond sombre appellent surFermer.
import { useEffect, useRef } from "react";

export default function Dialogue({ ouvert, surFermer, id, className, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (ouvert && !d.open) d.showModal();
    if (!ouvert && d.open) d.close();
  }, [ouvert]);
  return (
    <dialog ref={ref} id={id} className={className} onClose={surFermer} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      {ouvert ? children : null}
    </dialog>
  );
}

// En-tête commun : titre + bouton de fermeture
export function TeteDialogue({ titre, libelle = "Fermer", surFermer }) {
  return (
    <div className="dlg-tete">
      <h3>{titre}</h3>
      <button className="btn fantome petit" type="button" onClick={surFermer}>{libelle}</button>
    </div>
  );
}
