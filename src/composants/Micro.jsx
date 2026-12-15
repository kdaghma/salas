// Micro : maintenir pour parler (Voxtral transcrit, puis Mistral comprend), ou taper une phrase.
// Le son n'est jamais gardé : il part au serveur, est transcrit, puis oublié.
import { useEffect, useRef, useState } from "react";
import { changer, useMagasin } from "../magasin.js";
import { appeler, fluxMicro, statut, traiterPhrase } from "../service.js";
import { classes } from "../outils.js";
import { IconeClavier, IconeMicro, OndeDroite, OndeGauche } from "./Icones.jsx";

function typeAudio() {
  if (!window.MediaRecorder) return "";
  return ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

export default function Micro() {
  const m = useMagasin();
  const [actif, setActif] = useState(false);
  const [clavier, setClavier] = useState(false);
  const [saisie, setSaisie] = useState("");
  const enregistreur = useRef(null);
  const morceaux = useRef([]);
  const debut = useRef(0);
  const champ = useRef(null);
  useEffect(() => { if (clavier) champ.current?.focus(); }, [clavier]);

  const envoyerAudio = async () => {
    if (performance.now() - debut.current < 300) { statut("Trop court : maintenez le bouton pendant que vous parlez."); return; }
    const blob = new Blob(morceaux.current, { type: enregistreur.current.mimeType || "audio/mp4" });
    statut("Transcription…");
    try {
      const { texte } = await appeler("/api/transcribe", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      if (!texte) { statut("Rien compris, réessayez."); return; }
      await traiterPhrase(texte, "voix");
    } catch (e) {
      statut("Erreur : " + e.message);
    }
  };

  const demarrer = (e) => {
    e.preventDefault();
    const flux = fluxMicro();
    if (!flux) { statut("Micro indisponible : utilisez le clavier."); return; }
    if (enregistreur.current?.state === "recording") return;
    morceaux.current = [];
    const type = typeAudio();
    const r = new MediaRecorder(flux, type ? { mimeType: type } : undefined);
    r.ondataavailable = (ev) => { if (ev.data.size) morceaux.current.push(ev.data); };
    r.onstop = envoyerAudio;
    r.start();
    enregistreur.current = r;
    debut.current = performance.now();
    setActif(true);
    changer({ enregistrement: true });
    statut("");
  };

  const arreter = (e) => {
    e.preventDefault();
    if (enregistreur.current?.state === "recording") {
      enregistreur.current.stop();
      setActif(false);
      changer({ enregistrement: false });
    }
  };

  const envoyerTexte = (e) => {
    e.preventDefault();
    const texte = saisie;
    setSaisie("");
    traiterPhrase(texte, "clavier");
  };

  return (
    <div className={classes("pt-voix", clavier && "saisie-ouverte")} id="pt-voix">
      <form className="clavier" onSubmit={envoyerTexte}>
        <input id="saisie" className="champ" placeholder="Taper une phrase : « table 52, 4 personnes »" autoComplete="off" maxLength={500}
          ref={champ} value={saisie} onChange={(e) => setSaisie(e.target.value)} />
        <button className="btn" type="submit">OK</button>
      </form>
      <div className="dock">
        <span />
        <div className="dock-centre">
          <div className="onde">
            <OndeGauche />
            <button id="btn-parler" type="button" aria-label="Maintenir pour parler" className={actif ? "actif" : ""}
              onPointerDown={demarrer} onPointerUp={arreter} onPointerLeave={arreter} onPointerCancel={arreter} onContextMenu={(e) => e.preventDefault()}>
              <IconeMicro />
            </button>
            <OndeDroite />
          </div>
          <p className="libelle">{actif ? "J'écoute — relâchez pour envoyer" : "Maintenir pour parler"}</p>
          <p id="statut" className={m.statut.startsWith("Compris") ? "ok" : ""}>{m.statut}</p>
          <p className="derniere">{m.dernierePhrase}</p>
        </div>
        <div className="dock-clavier">
          <small>Taper une phrase…</small>
          <button id="btn-clavier" type="button" aria-label="Taper une phrase" aria-expanded={clavier} onClick={() => setClavier((x) => !x)}>
            <IconeClavier />
          </button>
        </div>
      </div>
    </div>
  );
}
