// Écran Équipe (directeur uniquement) : comptes, types de poste, statistiques, réglages, sécurité.
import { useState } from "react";
import { statistiques } from "../../logique.js";
import {
  DROITS, ECOUTES, DIRECTEUR, DELAIS_VERROUILLAGE, roleDe, enregistrerRole, supprimerRole, enregistrerCompte, supprimerCompte,
  enregistrerReglages, pinValide, longueurPin, genererCodeSecours, codeSecoursNormalise,
} from "../../comptes.js";
import { changer, lireMagasin, useMagasin } from "../magasin.js";
import { noter, appliquerVues } from "../service.js";
import { hacherPin } from "../pin.js";
import { montant, pluriel, minutes, classes } from "../outils.js";
import { exporter } from "./Pages.jsx";
import Dialogue, { TeteDialogue } from "./Dialogue.jsx";

const nomDroit = (id) => DROITS.find((d) => d.id === id)?.nom || id;
const nomEcoute = (id) => ECOUTES.find((e) => e.id === id)?.nom || id;

const LIBELLES_SECURITE = {
  installation: "Installation", connexion: "Connexion", echec_pin: "Code PIN incorrect", blocage: "Compte bloqué",
  verrouillage_auto: "Verrouillage automatique", secours_utilise: "Code de secours utilisé", echec_secours: "Code de secours incorrect",
  secours_cree: "Nouveau code de secours", pin_change: "Code PIN changé", equipe: "Équipe modifiée", reglages: "Réglages modifiés",
};

// Le résultat d'une modification de l'équipe : enregistrer (et noter dans le journal de sécurité), ou renvoyer l'erreur
function appliquerEquipe(resultat, description = "", type = "equipe") {
  if (resultat.erreur) return resultat.erreur;
  if (description) noter(type, description);
  const moi = resultat.equipe.comptes.find((c) => c.id === lireMagasin().moi?.id) || null;
  changer({ equipe: resultat.equipe, moi });
  appliquerVues();
  return null;
}

export default function Equipe() {
  const m = useMagasin();
  const [compte, setCompte] = useState(undefined);  // undefined : fermé ; null : nouveau ; objet : modifier
  const [poste, setPoste] = useState(undefined);
  const { equipe, moi } = m;
  if (roleDe(equipe, moi)?.id !== DIRECTEUR) return null;
  const comptes = [...equipe.comptes].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  return (
    <section className="page">
      <div className="titre"><h2>Équipe</h2><span>{`${pluriel(comptes.length, "compte")} · ${pluriel(equipe.roles.length, "type")} de poste`}</span></div>

      <div className="entete-section"><h3>Comptes</h3><button className="btn petit" type="button" onClick={() => setCompte(null)}>Ajouter un compte</button></div>
      <table className="liste-produits">
        <tbody>
          <tr><th>Nom</th><th>Type de poste</th><th /></tr>
          {comptes.map((c) => (
            <tr key={c.id}>
              <td><div className="nom">{c.nom}{c.id === moi.id && <> <span className="doux">(vous)</span></>}</div></td>
              <td className="doux">{roleDe(equipe, c)?.nom || "—"}</td>
              <td className="droite"><button className="btn petit" type="button" onClick={() => setCompte(c)}>Modifier</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="entete-section"><h3>Types de poste</h3><button className="btn petit" type="button" onClick={() => setPoste(null)}>Nouveau type de poste</button></div>
      <div className="postes">
        {equipe.roles.map((r) => {
          const n = equipe.comptes.filter((c) => c.roleId === r.id).length;
          const droits = r.id === DIRECTEUR ? "Tous les droits, plus l'équipe et les réglages" : r.droits.map(nomDroit).join(" · ") || "Aucun droit";
          return (
            <article key={r.id} className="poste">
              <header><strong>{r.nom}</strong><span className="doux">{pluriel(n, "compte")}</span></header>
              <p className="poste-titre">Droits</p><p>{droits}</p>
              <p className="poste-titre">Entend dans l'oreillette</p><p>{r.ecoute.map(nomEcoute).join(" · ") || "Rien (sauf les messages système)"}</p>
              <button className="btn petit" type="button" onClick={() => setPoste(r)}>Modifier</button>
            </article>
          );
        })}
      </div>

      <div className="entete-section"><h3>Statistiques du service</h3><button className="btn petit" type="button" onClick={exporter}>Exporter (CSV)</button></div>
      <Statistiques />

      <div className="entete-section"><h3>Réglages</h3></div>
      <Reglages />

      <JournalSecurite />

      <DialogueCompte compte={compte} surFermer={() => setCompte(undefined)} />
      <DialoguePoste poste={poste} surFermer={() => setPoste(undefined)} />
    </section>
  );
}

function Statistiques() {
  const { etat } = useMagasin();
  const s = statistiques(etat);
  const liste = (items, texte) => (items.length ? <ol>{items.map((x) => <li key={x.nom}>{texte(x)}</li>)}</ol> : <small>Rien pour le moment</small>);
  return (
    <div className="stats">
      <div className="stat"><span>Chiffre d'affaires</span><strong className="num">{montant(s.ca)} €</strong><small>{pluriel(s.tables, "table")} encaissée{s.tables > 1 ? "s" : ""}</small></div>
      <div className="stat"><span>Ticket moyen</span><strong className="num">{s.ticketMoyen == null ? "—" : montant(s.ticketMoyen) + " €"}</strong><small>{s.parCouvert == null ? "" : `${montant(s.parCouvert)} € par couvert · ${pluriel(s.couverts, "couvert")}`}</small></div>
      <div className="stat"><span>Par moyen de paiement</span><small className="num">Carte {montant(s.parMode.carte)} € · Espèces {montant(s.parMode.especes)} € · Autre {montant(s.parMode.autre)} €</small></div>
      <div className="stat"><span>Préparation moyenne au bar</span><strong className="num">{minutes(s.attenteBar)}</strong><small className="num">{minutes(s.attenteCuisine)} en cuisine</small></div>
      <div className="stat large"><span>Les plus demandés</span>{liste(s.plusVendus, (x) => `${x.nom} (${x.quantite})`)}</div>
      <div className="stat large"><span>Ruptures du service</span>{liste(s.ruptures, (x) => `${x.nom} (${x.fois})`)}</div>
    </div>
  );
}

function Reglages() {
  const { equipe, moi } = useMagasin();
  const [erreur, setErreur] = useState("");
  const [code, setCode] = useState("");
  const [delai, setDelai] = useState(equipe.reglages.verrouillageMinutes);
  const [vocabulaire, setVocabulaire] = useState(equipe.reglages.vocabulaire);
  const [confirmerSecours, setConfirmerSecours] = useState(false);
  const [codeSecours, setCodeSecours] = useState(null);

  const enregistrer = (reglages, description) => {
    const probleme = appliquerEquipe(enregistrerReglages(equipe, moi, reglages), description, "reglages");
    setErreur(probleme || "");
    return !probleme;
  };

  // Nouveau code de secours : deux appuis, car l'ancien code devient inutilisable
  const nouveauSecours = async () => {
    if (!confirmerSecours) { setConfirmerSecours(true); setTimeout(() => setConfirmerSecours(false), 4000); return; }
    setConfirmerSecours(false);
    const nouveau = genererCodeSecours((n) => crypto.getRandomValues(new Uint8Array(n)));
    if (enregistrer({ secoursHash: await hacherPin(codeSecoursNormalise(nouveau)) }, "Nouveau code de secours créé")) setCodeSecours(nouveau);
  };

  return (
    <div className="bloc">
      <form className="ligne-form reglage" onSubmit={(e) => { e.preventDefault(); if (enregistrer({ codeServeur: code }, "Code d'accès du serveur changé")) setCode(""); }}>
        <label htmlFor="reglage-code">Code d'accès du serveur (APP_CODE dans Vercel)</label>
        <div className="clavier">
          <input id="reglage-code" className="champ" type="password" autoComplete="off" maxLength={200} placeholder="Nouveau code" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn" type="submit">Enregistrer</button>
        </div>
        <p className="note">{equipe.reglages.codeServeur ? "Code enregistré sur cet appareil." : "Aucun code : la voix et le carnet commun ne fonctionneront pas."}</p>
      </form>
      <form className="ligne-form reglage" onSubmit={(e) => { e.preventDefault(); enregistrer({ verrouillageMinutes: Number(delai) }, `Verrouillage automatique : ${Number(delai) ? `${delai} minutes` : "jamais"}`); }}>
        <label htmlFor="reglage-verrouillage">Verrouillage automatique après une période sans utilisation</label>
        <div className="clavier">
          <select id="reglage-verrouillage" className="champ" value={delai} onChange={(e) => setDelai(Number(e.target.value))}>
            {DELAIS_VERROUILLAGE.map((x) => <option key={x} value={x}>{x ? `${x} minutes` : "Jamais"}</option>)}
          </select>
          <button className="btn" type="submit">Enregistrer</button>
        </div>
        <p className="note">Mettre « Jamais » sur une tablette fixe du bar ou de la cuisine.</p>
      </form>
      <form className="ligne-form reglage" onSubmit={(e) => { e.preventDefault(); enregistrer({ vocabulaire }, "Vocabulaire du restaurant modifié"); }}>
        <label htmlFor="reglage-vocabulaire">Vocabulaire du restaurant (un mot ou surnom par ligne, 30 lignes au plus)</label>
        <textarea id="reglage-vocabulaire" className="champ" maxLength={3100} spellCheck={false} value={vocabulaire} onChange={(e) => setVocabulaire(e.target.value)}
          placeholder={"la maison = Côtes-du-rhône\nun demi = Bière pression 25 cl\nle classique = Burger maison"} />
        <p className="note">Aide l'IA à comprendre les mots propres à votre équipe.</p>
        <button className="btn" type="submit">Enregistrer</button>
      </form>
      <div className="ligne-form reglage">
        <label>Code de secours du directeur</label>
        <p className="note">{equipe.reglages.secoursHash
          ? "Un code de secours existe. En créer un nouveau rend l'ancien inutilisable."
          : "Aucun code de secours : si le directeur oublie son code PIN, rien ne permet de le récupérer."}</p>
        <button className="btn" type="button" onClick={nouveauSecours}>{confirmerSecours ? "Confirmer : remplacer le code de secours" : "Créer un nouveau code de secours"}</button>
      </div>
      <p className="erreurs">{erreur}</p>

      {/* Code de secours : affiché une seule fois, par-dessus tout */}
      {codeSecours && (
        <div id="depart">
          <div className="boite">
            <h1>Code de secours</h1>
            <p className="sous">Notez ce code sur papier et rangez-le en lieu sûr. Il permet de choisir un nouveau code PIN de directeur en cas d'oubli. Il ne sera plus jamais affiché, et il ne sert qu'une fois.</p>
            <div className="code-secours">{codeSecours}</div>
            <button className="btn principal" type="button" onClick={() => setCodeSecours(null)}>J'ai noté le code</button>
          </div>
        </div>
      )}
    </div>
  );
}

function JournalSecurite() {
  const { securite } = useMagasin();
  const lignes = securite.slice(0, 60);
  return (
    <>
      <div className="entete-section"><h3>Journal de sécurité</h3><span className="doux">{securite.length ? pluriel(securite.length, "événement") : ""}</span></div>
      <table className="liste-produits journal-securite">
        <tbody>
          {lignes.length ? (
            <>
              <tr><th>Heure</th><th>Événement</th><th className="masquable">Détail</th><th>Par</th></tr>
              {lignes.map((j, i) => (
                <tr key={i} className={/echec|blocage/.test(j.type) ? "echec" : ""}>
                  <td className="num doux">{new Date(j.heure).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{Object.hasOwn(LIBELLES_SECURITE, j.type) ? LIBELLES_SECURITE[j.type] : j.type}</td>
                  <td className="masquable doux">{j.detail}</td>
                  <td className="doux">{j.par || "—"}</td>
                </tr>
              ))}
            </>
          ) : <tr><td className="vide">Aucun événement.</td></tr>}
        </tbody>
      </table>
    </>
  );
}

// Deux appuis pour supprimer
function BoutonSupprimer({ surConfirmer, hidden }) {
  const [confirme, setConfirme] = useState(false);
  return (
    <button className="btn danger" type="button" hidden={hidden} onClick={() => { if (!confirme) { setConfirme(true); return; } surConfirmer(); }}>
      {confirme ? "Confirmer la suppression" : "Supprimer"}
    </button>
  );
}

function DialogueCompte({ compte, surFermer }) {
  const { equipe, moi } = useMagasin();
  const [erreur, setErreur] = useState("");
  const ouvert = compte !== undefined;
  const fermer = () => { setErreur(""); surFermer(); };

  const envoyer = async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const pin = f.elements.pin.value.trim();
    const roleId = f.elements.role.value;
    if (pin) {
      const probleme = pinValide(pin, longueurPin(roleId));
      if (probleme) { setErreur(probleme); return; }
    }
    const id = compte?.id || null;
    const nom = f.elements.nom.value.trim();
    const nomPoste = equipe.roles.find((r) => r.id === roleId)?.nom || "";
    const resultat = enregistrerCompte(equipe, moi, { id, nom, roleId, pinHash: pin ? await hacherPin(pin) : null });
    const description = `${id ? "Compte modifié" : "Compte créé"} : ${nom} (${nomPoste})${id && pin ? ", nouveau code PIN" : ""}`;
    const probleme = appliquerEquipe(resultat, description);
    if (probleme) setErreur(probleme); else fermer();
  };

  const supprimer = () => {
    const probleme = appliquerEquipe(supprimerCompte(equipe, moi, compte?.id), `Compte supprimé : ${compte?.nom || ""}`);
    if (probleme) setErreur(probleme); else fermer();
  };

  return (
    <Dialogue ouvert={ouvert} surFermer={fermer}>
      <form onSubmit={envoyer} key={compte?.id || "nouveau"}>
        <TeteDialogue titre={compte ? `Modifier ${compte.nom}` : "Nouveau compte"} surFermer={fermer} />
        <div className="dlg-corps champs">
          <label htmlFor="compte-nom">Nom</label>
          <input id="compte-nom" name="nom" className="champ" autoComplete="off" maxLength={40} required defaultValue={compte?.nom || ""} />
          <label htmlFor="compte-role">Type de poste</label>
          <select id="compte-role" name="role" className="champ" defaultValue={compte?.roleId || "serveur"}>
            {equipe.roles.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
          </select>
          <label htmlFor="compte-pin">Code PIN</label>
          <input id="compte-pin" name="pin" className="champ" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6}
            required={!compte} placeholder={compte ? "Laisser vide pour ne pas changer" : "4 à 6 chiffres"} />
          <p className="erreurs">{erreur}</p>
        </div>
        <div className="dlg-pied">
          <BoutonSupprimer hidden={!compte || compte.id === moi.id} surConfirmer={supprimer} />
          <button className="btn principal" type="submit">Enregistrer</button>
        </div>
      </form>
    </Dialogue>
  );
}

function Cases({ liste, coches, nom, desactive }) {
  return liste.map((x) => (
    <label key={x.id} className={classes("case", desactive && "desactivee")}>
      <input type="checkbox" name={nom} value={x.id} defaultChecked={coches.includes(x.id)} disabled={desactive} />
      <span><b>{x.nom}</b>{x.detail && <small>{x.detail}</small>}</span>
    </label>
  ));
}

function DialoguePoste({ poste, surFermer }) {
  const { equipe, moi } = useMagasin();
  const [erreur, setErreur] = useState("");
  const ouvert = poste !== undefined;
  const directeur = poste?.id === DIRECTEUR;
  const fermer = () => { setErreur(""); surFermer(); };

  const envoyer = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const coches = (nom) => [...f.querySelectorAll(`input[name="${nom}"]:checked`)].map((x) => x.value);
    const id = poste?.id || null;
    const nom = f.elements.nom.value;
    const resultat = enregistrerRole(equipe, moi, { id, nom, droits: coches("droit"), ecoute: coches("ecoute") });
    const droits = coches("droit").map(nomDroit).join(", ") || "aucun droit";
    const probleme = appliquerEquipe(resultat, `${id ? "Poste modifié" : "Poste créé"} : ${nom.trim()} (${droits})`);
    if (probleme) setErreur(probleme); else fermer();
  };

  const supprimer = () => {
    const probleme = appliquerEquipe(supprimerRole(equipe, moi, poste?.id), `Poste supprimé : ${poste?.nom || ""}`);
    if (probleme) setErreur(probleme); else fermer();
  };

  return (
    <Dialogue ouvert={ouvert} surFermer={fermer} className="large">
      <form onSubmit={envoyer} key={poste?.id || "nouveau"}>
        <TeteDialogue titre={poste ? `Modifier « ${poste.nom} »` : "Nouveau type de poste"} surFermer={fermer} />
        <div className="dlg-corps champs defilant">
          <label htmlFor="role-nom">Nom du poste</label>
          <input id="role-nom" name="nom" className="champ" autoComplete="off" maxLength={40} required placeholder="Ex. : Sommelier, Runner, Commis" defaultValue={poste?.nom || ""} />
          <p className="dlg-label">Ce qu'il a le droit de faire</p>
          <div className="cases">
            {directeur && <p className="note">Le directeur a toujours tous les droits.</p>}
            <Cases liste={DROITS} coches={directeur ? DROITS.map((d) => d.id) : poste?.droits || []} nom="droit" desactive={directeur} />
          </div>
          <p className="dlg-label">Ce qu'il entend dans l'oreillette</p>
          <div className="cases"><Cases liste={ECOUTES} coches={poste?.ecoute || []} nom="ecoute" desactive={false} /></div>
          <p className="note">Les messages système (refus de droit, phrase non comprise) sont toujours entendus.</p>
          <p className="erreurs">{erreur}</p>
        </div>
        <div className="dlg-pied">
          <BoutonSupprimer hidden={!poste || directeur} surConfirmer={supprimer} />
          <button className="btn principal" type="submit">Enregistrer</button>
        </div>
      </form>
    </Dialogue>
  );
}
