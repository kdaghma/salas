// Écrans d'accueil : première installation, choix de la personne, code PIN, code de secours.
import { useEffect, useRef, useState } from "react";
import {
  DIRECTEUR, roleDe, installer, pinValide, longueurPin, changerMonPin, reinitialiserPin, genererCodeSecours, codeSecoursNormalise,
} from "../../comptes.js";
import { changer, useMagasin } from "../magasin.js";
import { hacherPin, verifierPin, attenteRestante, noterEchec, effacerEchecs } from "../pin.js";
import { noter, ouvrirSession } from "../service.js";
import { classes } from "../outils.js";

const nouveauCodeSecours = () => genererCodeSecours((n) => crypto.getRandomValues(new Uint8Array(n)));
const CLE_SECOURS = "secours";
const valeur = (form, nom) => form.elements[nom].value.trim();

export default function Depart() {
  const { equipe } = useMagasin();
  const [ecran, setEcran] = useState(equipe.comptes.length ? "connexion" : "installation");
  const [compteId, setCompteId] = useState(null);
  const [secours, setSecours] = useState(null); // { code, ensuite } : code de secours à afficher une fois
  const compte = equipe.comptes.find((c) => c.id === compteId) || null;

  if (!window.crypto?.subtle) {
    return (
      <div id="depart">
        <div className="boite large"><h1>Qui prend le service ?</h1>
          <p className="erreurs">Ouvrez l'application en https (adresse sécurisée) : les codes PIN ne peuvent pas être vérifiés autrement.</p>
        </div>
      </div>
    );
  }

  const afficherSecours = (code, ensuite) => { setSecours({ code, ensuite }); setEcran("secours-affiche"); };
  const accueil = () => { setCompteId(null); setEcran(equipe.comptes.length ? "connexion" : "installation"); };

  return (
    <div id="depart">
      {ecran === "installation" && <Installation afficherSecours={afficherSecours} />}
      {ecran === "connexion" && (
        <div className="boite large">
          <h1>Qui prend le service ?</h1>
          <p className="sous">Touchez votre nom puis tapez votre code PIN.</p>
          <div className="personnes">
            {[...equipe.comptes].sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((c) => (
              <button key={c.id} className="personne" type="button" onClick={() => { setCompteId(c.id); setEcran("pin"); }}>
                <b>{c.nom}</b><span>{roleDe(equipe, c)?.nom || ""}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {ecran === "pin" && compte && (
        <Pin compte={compte} surRetour={accueil} surOublie={() => setEcran("secours")} surNouveauPin={() => setEcran("nouveau-pin")} />
      )}
      {ecran === "secours-affiche" && secours && (
        <div className="boite">
          <h1>Code de secours</h1>
          <p className="sous">Notez ce code sur papier et rangez-le en lieu sûr. Il permet de choisir un nouveau code PIN de directeur en cas d'oubli. Il ne sera plus jamais affiché, et il ne sert qu'une fois.</p>
          <div className="code-secours">{secours.code}</div>
          <button className="btn principal" type="button" onClick={() => { const suite = secours.ensuite; setSecours(null); suite(); }}>J'ai noté le code</button>
        </div>
      )}
      {ecran === "secours" && compte && (
        <Secours compte={compte} surRetour={() => setEcran("pin")} afficherSecours={afficherSecours} />
      )}
      {ecran === "nouveau-pin" && compte && <NouveauPin compte={compte} />}
    </div>
  );
}

function Installation({ afficherSecours }) {
  const { equipe } = useMagasin();
  const [erreur, setErreur] = useState("");
  const envoyer = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const pin = valeur(f, "pin");
    const probleme = pinValide(pin, longueurPin(DIRECTEUR));
    if (probleme) { setErreur(probleme); return; }
    if (pin !== valeur(f, "pin2")) { setErreur("Les deux codes PIN ne sont pas identiques."); return; }
    const code = nouveauCodeSecours();
    const r = installer(equipe, {
      nom: f.elements.nom.value, pinHash: await hacherPin(pin), codeServeur: f.elements.code.value,
      secoursHash: await hacherPin(codeSecoursNormalise(code)),
    });
    if (r.erreur) { setErreur(r.erreur); return; }
    changer({ equipe: r.equipe });
    const directeur = r.equipe.comptes[0];
    noter("installation", "compte directeur créé", directeur.nom);
    afficherSecours(code, () => ouvrirSession(directeur));
  };
  return (
    <div className="boite">
      <h1>Première installation</h1>
      <p className="sous">Créez le compte du directeur. Lui seul pourra ensuite créer les comptes de l'équipe et régler les droits.</p>
      <form onSubmit={envoyer}>
        <label htmlFor="inst-nom">Votre nom</label>
        <input id="inst-nom" name="nom" className="champ" autoComplete="off" maxLength={40} required />
        <label htmlFor="inst-pin">Code PIN du directeur (6 chiffres)</label>
        <input id="inst-pin" name="pin" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
        <label htmlFor="inst-pin2">Confirmer le code PIN</label>
        <input id="inst-pin2" name="pin2" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
        <label htmlFor="inst-code">Code d'accès du serveur (APP_CODE dans Vercel)</label>
        <input id="inst-code" name="code" className="champ" type="password" autoComplete="off" maxLength={200} />
        <button className="btn principal" type="submit">Créer le compte directeur</button>
        <p className="erreurs">{erreur}</p>
      </form>
    </div>
  );
}

function Pin({ compte, surRetour, surOublie, surNouveauPin }) {
  const { equipe } = useMagasin();
  const [saisi, setSaisi] = useState("");
  const [erreur, setErreur] = useState("");
  const verification = useRef(false);

  const valider = async (pin) => {
    const attente = attenteRestante(compte.id);
    if (attente) { setErreur(`Trop d'essais. Réessayez dans ${Math.ceil(attente / 1000)} s.`); return; }
    if (pin.length < 4 || verification.current) return;
    verification.current = true;
    const ok = await verifierPin(pin, compte.pinHash);
    verification.current = false;
    setSaisi("");
    if (!ok) {
      const echecs = noterEchec(compte.id);
      const bloque = attenteRestante(compte.id);
      noter(bloque ? "blocage" : "echec_pin", bloque ? `bloqué ${Math.ceil(bloque / 1000)} s après ${echecs} échecs` : `essai ${echecs}`, compte.nom);
      setErreur(bloque ? `Code incorrect. Compte bloqué ${Math.ceil(bloque / 1000)} s.` : "Code incorrect.");
      return;
    }
    effacerEchecs(compte.id);
    // Un directeur doit avoir un code de 6 chiffres : on lui en fait choisir un avant d'ouvrir la session
    if (pin.length < longueurPin(compte.roleId)) { surNouveauPin(); return; }
    noter("connexion", roleDe(equipe, compte)?.nom || "", compte.nom);
    ouvrirSession(compte);
  };

  const touche = (t) => {
    setErreur("");
    if (t === "effacer") setSaisi((s) => s.slice(0, -1));
    else if (t === "valider") valider(saisi);
    else if (/^\d$/.test(t)) setSaisi((s) => (s.length < 6 ? s + t : s));
  };

  // Clavier physique : chiffres, effacement, Entrée
  const toucheRef = useRef(touche);
  toucheRef.current = touche;
  useEffect(() => {
    const clavier = (e) => {
      if (/^\d$/.test(e.key)) toucheRef.current(e.key);
      else if (e.key === "Backspace") toucheRef.current("effacer");
      else if (e.key === "Enter") toucheRef.current("valider");
    };
    document.addEventListener("keydown", clavier);
    return () => document.removeEventListener("keydown", clavier);
  }, []);

  const pave = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "effacer", "0", "valider"];
  return (
    <div className="boite">
      <button className="btn fantome petit retour" type="button" onClick={surRetour}>Retour</button>
      <h1>{compte.nom}</h1>
      <p className="sous">{roleDe(equipe, compte)?.nom || ""}</p>
      <div className="points-pin" aria-label="Code saisi">
        {Array.from({ length: 6 }, (_, i) => <span key={i} className={i < saisi.length ? "plein" : ""} />)}
      </div>
      <div className="pave">
        {pave.map((t) => (
          <button key={t} type="button" className={classes(t === "effacer" && "secondaire", t === "valider" && "valider")} onClick={() => touche(t)}>
            {t === "effacer" ? "Effacer" : t === "valider" ? "OK" : t}
          </button>
        ))}
      </div>
      <p className="erreurs">{erreur}</p>
      {compte.roleId === DIRECTEUR && <button className="lien-discret" type="button" onClick={surOublie}>Code PIN oublié ?</button>}
    </div>
  );
}

// Code PIN oublié (directeur) : code de secours, soumis au même blocage que le code PIN
function Secours({ compte, surRetour, afficherSecours }) {
  const { equipe } = useMagasin();
  const [erreur, setErreur] = useState("");
  const existe = Boolean(equipe.reglages.secoursHash);
  const envoyer = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const attente = attenteRestante(CLE_SECOURS);
    if (attente) { setErreur(`Trop d'essais. Réessayez dans ${Math.ceil(attente / 1000)} s.`); return; }
    const pin = valeur(f, "pin");
    const probleme = pinValide(pin, longueurPin(DIRECTEUR));
    if (probleme) { setErreur(probleme); return; }
    if (pin !== valeur(f, "pin2")) { setErreur("Les deux codes PIN ne sont pas identiques."); return; }
    const ok = await verifierPin(codeSecoursNormalise(f.elements.code.value), equipe.reglages.secoursHash);
    if (!ok) {
      noterEchec(CLE_SECOURS);
      noter("echec_secours", `pour ${compte.nom}`, compte.nom);
      const bloque = attenteRestante(CLE_SECOURS);
      setErreur(bloque ? `Code de secours incorrect. Bloqué ${Math.ceil(bloque / 1000)} s.` : "Code de secours incorrect.");
      return;
    }
    effacerEchecs(CLE_SECOURS);
    effacerEchecs(compte.id);
    // Le code de secours ne sert qu'une fois : un nouveau est créé et affiché
    const nouveau = nouveauCodeSecours();
    const r = reinitialiserPin(equipe, compte.id, await hacherPin(pin), await hacherPin(codeSecoursNormalise(nouveau)));
    if (r.erreur) { setErreur(r.erreur); return; }
    changer({ equipe: r.equipe });
    const c = r.equipe.comptes.find((x) => x.id === compte.id);
    noter("secours_utilise", "nouveau code PIN choisi, nouveau code de secours créé", c.nom);
    afficherSecours(nouveau, () => { noter("connexion", roleDe(r.equipe, c)?.nom || "", c.nom); ouvrirSession(c); });
  };
  return (
    <div className="boite">
      <button className="btn fantome petit retour" type="button" onClick={surRetour}>Retour</button>
      <h1>Code PIN oublié</h1>
      <p className="sous">{existe
        ? `${compte.nom} : tapez le code de secours noté à l'installation, puis un nouveau code PIN.`
        : "Aucun code de secours n'existe sur cet appareil. Un autre directeur peut vous donner un nouveau code PIN dans l'onglet Équipe."}</p>
      {existe && (
        <form onSubmit={envoyer}>
          <label htmlFor="secours-code">Code de secours</label>
          <input id="secours-code" name="code" className="champ" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="XXXX-XXXX-XXXX" required />
          <label htmlFor="secours-pin">Nouveau code PIN (6 chiffres)</label>
          <input id="secours-pin" name="pin" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
          <label htmlFor="secours-pin2">Confirmer le code PIN</label>
          <input id="secours-pin2" name="pin2" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
          <button className="btn principal" type="submit">Changer le code PIN</button>
          <p className="erreurs">{erreur}</p>
        </form>
      )}
    </div>
  );
}

// Nouveau code PIN obligatoire (après un code correct, donc la personne est bien identifiée)
function NouveauPin({ compte }) {
  const { equipe } = useMagasin();
  const [erreur, setErreur] = useState("");
  const envoyer = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const pin = valeur(f, "pin");
    const probleme = pinValide(pin, longueurPin(compte.roleId));
    if (probleme) { setErreur(probleme); return; }
    if (pin !== valeur(f, "pin2")) { setErreur("Les deux codes PIN ne sont pas identiques."); return; }
    const r = changerMonPin(equipe, compte, await hacherPin(pin));
    if (r.erreur) { setErreur(r.erreur); return; }
    changer({ equipe: r.equipe });
    const c = r.equipe.comptes.find((x) => x.id === compte.id);
    noter("pin_change", "passage à 6 chiffres", c.nom);
    noter("connexion", roleDe(r.equipe, c)?.nom || "", c.nom);
    ouvrirSession(c);
  };
  return (
    <div className="boite">
      <h1>Nouveau code PIN</h1>
      <p className="sous">Un directeur doit désormais avoir un code PIN de 6 chiffres. Choisissez-en un nouveau.</p>
      <form onSubmit={envoyer}>
        <label htmlFor="nouveau-pin">Nouveau code PIN (6 chiffres)</label>
        <input id="nouveau-pin" name="pin" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
        <label htmlFor="nouveau-pin2">Confirmer le code PIN</label>
        <input id="nouveau-pin2" name="pin2" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required />
        <button className="btn principal" type="submit">Enregistrer</button>
        <p className="erreurs">{erreur}</p>
      </form>
    </div>
  );
}
