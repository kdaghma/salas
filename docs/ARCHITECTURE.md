# Architecture

Comment l'application est construite, et où se trouve chaque chose.

## Vue d'ensemble

```
Téléphone / tablette (navigateur, React)              Vercel (serveur, Paris)        Mistral / Supabase (UE)
────────────────────────────────────────              ───────────────────────        ───────────────────────
 login.html : e-mail + mot de passe ──────────────── api/config.js (adresse + clé publique)
   └─ session, puis rôle lu dans « profils » ──────────────────────────────────────►  Supabase Auth + profils (RLS)
 Caisse : nom + code PIN (comptes.js)
 [Maintenir pour parler]
   micro → audio  ───────────────────────────────►  api/transcribe.js  ─────────►  Voxtral (voix → texte)
                  ◄───────────────── texte ───────
 texte + carte + tables  ────────────────────────►  api/comprendre.js  ─────────►  Mistral Small (texte → JSON)
                  ◄──────────────── actions ──────
 comptes.js retire les actions interdites pour ce poste
 logique.js applique les actions TOUT DE SUITE (réponse immédiate, même hors ligne)
 écran + oreillette, filtrée selon ce que ce poste doit entendre
 file d'attente (synchro.js) ────────────────────►  api/carnet.js : relit, réapplique
                                                    logique.js (le directeur), écrit ─►  Supabase : le carnet commun
 autres téléphones ◄──── « version N » (temps réel) ─────────────────────────────────  (tables, bons, journal, messages)
   └─ relisent ce qui est nouveau ───────────────►  api/carnet.js « lire »
```

Principe central : **l'IA ne décide de rien**. Elle traduit seulement une phrase en actions JSON.
Toutes les règles (allergies, ruptures, envoi, annulation) sont dans `logique.js`. Ce fichier est
prévisible et couvert par des tests automatiques. **Le carnet commun note, il ne décide rien non
plus** : le serveur réapplique `logique.js` avant d'écrire. Détail : [CARNET.md](CARNET.md).

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page vide où React affiche l'appli (`<div id="racine">`) |
| `login.html`, `login.css`, `login.js` | Accueil de Salas et connexion par compte (e-mail + mot de passe) : présentation en trois chapitres, démo, puis la suite de la page (problème, solution, étapes animées, avantages, offre et formulaire d'essai), tiroir de connexion. JavaScript simple, sans React. Voir [CONNEXION.md](CONNEXION.md) |
| `contact.js` | Règles du formulaire d'essai gratuit (`verifierDemande`, `estUnRobot`), communes à la page et à `api/contact.js`. Pur, donc testé |
| `histoire.js` | Le récit de l'accueil : jalons du service, caméra, trajets, étiquettes. Pur (ni DOM ni Three.js), donc testé |
| `hud.js` | Le moniteur « Sala Voice & Flux » de l'accueil : onde, transcription, journal. **Simulé** : ni micro, ni réseau |
| `scene3d.js` | La maquette 3D (Three.js), chargée à la demande par `login.js` (`import()`), jamais par la caisse |
| `admin.html`, `admin.js` | Espace responsable (rôle `admin`) |
| `auth.js` | Connexion Supabase Auth sans bibliothèque : session, rôle, mot de passe oublié, erreurs en français. Testable seul |
| `styles.css` | Toute la feuille de style (aucun style en ligne) |
| `src/main.jsx` | Point d'entrée : charge le style et affiche `App` |
| `src/App.jsx` | Assemblage : écrans d'accueil, onglets, fenêtres, verrouillage automatique |
| `src/magasin.js` | Tout l'état de l'appli en un seul endroit (`useMagasin`, `changer`), gardé dans le stockage de l'appareil |
| `src/service.js` | Tout ce qui change l'état : phrase, actions, oreillette, session, carnet commun (file d'attente, relecture, temps réel) |
| `src/interface.js` | Enchaînements d'écran : fenêtres, choix de table, ajout de produit |
| `src/pin.js` | Hachage et vérification des codes PIN, blocage après 5 échecs |
| `src/tempsReel.js` | Écoute du canal temps réel Supabase (WebSocket, sans bibliothèque) |
| `src/outils.js` | Petits outils d'affichage (heure, montant, teintes, regroupement des lignes) |
| `src/composants/*.jsx` | Les écrans : `Depart` (connexion), `BarreHaut`, `Bandeau`, `Caisse`, `Ticket`, `Micro`, `Pages` (Salle, Bar, Cuisine, Carte), `Equipe`, `Fenetres`, `Dialogue`, `Icones` |
| `logique.js` | Règles du service, et `appliquerOperation` (point d'entrée unique, téléphone et serveur). Sans navigateur ni IA, testable seul |
| `comptes.js` | Comptes, types de poste, droits, écoute, règles des codes PIN. Testable seul |
| `synchro.js` | Copie locale du carnet, actions en attente rejouées, tri des messages des autres téléphones. Testable seul |
| `api/transcribe.js` | Fonction serveur : audio → texte (Voxtral) |
| `api/comprendre.js` | Fonction serveur : texte → actions JSON (Mistral Small) + filtrage de la réponse (`nettoyer`) |
| `api/carnet.js` | Fonction serveur : le carnet commun (lire, agir, nouveau service) |
| `api/config.js` | Fonction serveur : adresse Supabase + clé **publique** pour la page de connexion (`configPublique`) |
| `api/contact.js` | Fonction serveur publique : reçoit une demande d'essai, réapplique `contact.js` et l'ajoute à la table `demandes_essai` (clé secrète, droit d'ajout seulement) |
| `api/_carnet.js` | Le « directeur » : contrôle des opérations reçues (`operationPropre`), application des règles, écriture avec nouvel essai en cas de conflit, appels à Supabase |
| `api/_commun.js` | Code d'accès, clé, limite de débit, taille des requêtes, erreurs génériques. Le `_` empêche Vercel d'en faire une adresse publique |
| `supabase/migrations/` | Tables, vues, fonctions et sécurité de la base, une migration par changement (envoyées par `npx supabase db push --remote`) |
| `supabase/config.jsonc` | Réglages du projet Supabase gardés dans le code : connexion (inscriptions fermées, mot de passe de 8 caractères, adresses de retour), aucun accès automatique aux nouvelles tables |
| `public/carte-exemple.csv` | Carte de 20 produits pour tester |
| `tests/test.mjs` | Tests automatiques (règles, droits, serveur, attaques, synchro) |
| `tests/sql.mjs` | Tests de la base sur PGlite, dont deux téléphones de bout en bout |
| `vite.config.js` | Compilation des trois pages (`index`, `login`, `admin`) vers `dist/` ; remplace `{{VERSION}}` (version affichée au bas du tiroir de connexion) par la version de `package.json` |
| `vercel.json` | Compilation, région (Paris), en-têtes de sécurité HTTP (CSP, anti-iframe…) |
| `.vercelignore` | Fichiers jamais publiés (docs, tests, `.md`, `.env`, `supabase`) |

L'interface est compilée par Vite (`npm run build`, lancé par Vercel à chaque mise en ligne). Les
fonctions serveur et les fichiers `logique.js`, `comptes.js`, `synchro.js` sont du JavaScript
ordinaire, partagé entre le téléphone, le serveur et les tests.

**Dépendances de l'accueil (0.10.0)** : `three` (la maquette 3D) et la police `@fontsource/inter`,
toutes en version exacte. Vite les place dans `dist/` :
la page ne charge rien d'un autre site. Three.js forme un fichier à part (~580 kB, ~145 kB
compressé) que seul l'accueil télécharge, et seulement si WebGL existe.

## L'état du service (`etat`)

Tout le service tient dans un seul objet, créé par `etatInitial()` dans `logique.js` :

```js
etat = {
  produits: [Produit],          // la carte importée
  epuises: ["VIN-088"],         // ids des produits en rupture
  tables: { "52": Table },      // tables ouvertes, rangées par numéro (chaîne)
  tickets: [Bon],               // bons envoyés au bar / en cuisine
  journal: [{ heure, type, detail }],  // trace de tout ce qui s'est passé
  encaissements: [Encaissement],        // tables payées pendant le service
  compteur: 12,                 // sert à créer des ids uniques (L13, T14…)
}
```

**Produit** (créé par `parserCSV`)
```js
{ id: "VIN-088", nom: "Côtes-du-rhône", categorie: "Vins rouges", prix: 32,
  destination: "bar" | "cuisine", allergenes: ["sulfites"], formats: ["bouteille", "verre"] }
```

**Table**
```js
{ numero: "52", couverts: 4, ouverteA: "ISO date", allergies: ["gluten"],
  serveur: "Léa",       // la personne qui a ouvert la table : « prête » n'est dit qu'à elle
  enAttente: [Ligne],   // commandé, pas encore envoyé
  envoyees: [Ligne] }   // déjà parti au bar / en cuisine
```

**Ligne**
```js
{ id: "L7", produitId: "PLT-014", nom: "Côte de bœuf", quantite: 2, format: null,
  modificateurs: ["saignante"], destination: "cuisine",
  aPreciser: false,      // true si le produit a plusieurs formats et qu'aucun n'a été dit
  alerte: ["gluten"],    // présent si un allergène de la table est concerné
  confirme: true }       // présent si l'allergie a été vérifiée (« envoie quand même »)
```

Les lignes et les messages du journal peuvent porter `par: "Léa"` : le nom de la personne
connectée qui a fait l'action.

**Encaissement** (créé par `encaisser`)
```js
{ heure: "ISO date", table: "52", montant: 92, mode: "carte" | "especes" | "autre",
  articles: 4, couverts: 4, lignes: [{ nom, quantite }], par: "Léa" }
```

Une entrée de journal `pret` porte aussi `destination` et `minutes` (durée de préparation) : les
statistiques la retrouvent même après la fermeture de la table. Un état enregistré par une
ancienne version est complété au chargement par `migrerEtat()`.

**Bon** (ticket bar / cuisine)
```js
{ id: "T9", table: "52", destination: "bar" | "cuisine", lignes: [Ligne],
  heure: "ISO date", statut: "a_faire" | "pret", pretA: "ISO date" }
```

## L'équipe (`equipe`)

Créée par `equipeInitiale()` dans `comptes.js` :

```js
equipe = {
  roles: [Role],                       // types de poste
  comptes: [{ id: "C2", nom: "Léa", roleId: "serveur", pinHash: "pbkdf2$150000$sel$empreinte" }],
  reglages: {
    codeServeur: "…",                  // APP_CODE envoyé au serveur Vercel
    verrouillageMinutes: 15,           // 0 = jamais (DELAIS_VERROUILLAGE)
    vocabulaire: "la maison = …",      // 30 lignes de 100 caractères au plus
    secoursHash: "pbkdf2$…",           // code de secours du directeur, haché
  },
  compteur: 7,
  version: 2,                          // VERSION_EQUIPE : migrerEquipe() met à niveau les anciennes équipes
}
Role = { id: "serveur", nom: "Serveur", systeme?: true,
         droits: ["commander", "envoyer", …],      // voir DROITS
         ecoute: ["commande", "allergie", …] }      // voir ECOUTES
```

Types fournis au départ : Directeur (système, non modifiable), Responsable de salle, Serveur,
Barman, Cuisinier. Le directeur peut les modifier ou en créer d'autres (Sommelier, Runner…).

Toutes les fonctions qui modifient l'équipe (`enregistrerRole`, `enregistrerCompte`,
`supprimerRole`, `supprimerCompte`, `enregistrerReglages`) reçoivent l'auteur. Elles refusent si ce
n'est pas un directeur de l'équipe, et renvoient `{ equipe, erreur }`.

Règle importante : les fonctions de `logique.js` et de `comptes.js` **ne modifient jamais** l'état reçu. Elles en font
une copie (`structuredClone`) et renvoient le nouvel état. `src/service.js` remplace alors `etat`
par ce nouvel état (`changer({ etat })`), et React redessine l'écran.

## Les messages

Chaque action renvoie des messages `{ priorite, texte, categorie }` :

| Priorité | Sens | Exemples | Affichage |
|---|---|---|---|
| 1 | Critique | allergie | rouge, dit en premier |
| 2 | Urgent | rupture, plat prêt, question, annulation | orange |
| 3 | Normal | table ouverte, commande notée | gris |
| 4 | Information | (réservé : assistants spécialisés) | écran seulement, **jamais dit** |

La **catégorie** décide qui l'entend : `commande`, `allergie`, `rupture`, `annulation`,
`bon_bar`, `bon_cuisine`, `pret_bar`, `pret_cuisine`, `systeme`. Chaque type de poste a sa liste
d'écoute, réglée par le directeur. `systeme` (refus de droit, phrase non comprise) est toujours
entendu.

Les messages sont triés par priorité. L'oreillette dit les 3 premiers **parmi ceux que le poste
entend**. Pour une action faite **au doigt**, elle ne dit en plus que les priorités 1 et 2
(`annoncer(…, { manuel: true })`). Le journal à l'écran montre tout.

Un message peut porter `pour: "Léa"` : il ne s'adresse qu'à cette personne (« 12, prête en
cuisine » va au serveur de la table). Les messages des **autres téléphones** arrivent par le carnet
commun ; un téléphone n'en entend que les catégories d'équipe (`CATEGORIES_EQUIPE` dans
`synchro.js` : nouveaux bons, plats prêts, ruptures), jamais ses propres messages ni les
confirmations des autres (`messagesAEntendre`).

## Stockage sur l'appareil (localStorage)

| Clé | Contenu |
|---|---|
| `etat` | l'objet `etat` complet |
| `fil` | le journal affiché (80 dernières entrées) |
| `equipe` | comptes, types de poste, réglages (codes PIN hachés uniquement) |
| `verrous` | nombre d'échecs de code PIN par compte (et `secours` pour le code de secours), et fin du blocage |
| `securite` | journal de sécurité (200 événements au plus) |
| `code` | ancienne version : code d'accès, repris automatiquement dans `equipe.reglages` |
| `tableCourante` | la table affichée dans le ticket |
| `categorie` | la catégorie sélectionnée dans la caisse |
| `affichage` | produits en liste ou en tuiles |
| `carnet` | dernière copie du carnet commun (service, version, carte, journal, encaissements, derniers numéros lus) |
| `attente` | actions pas encore reçues par le serveur : `{ id, op, auteur, textes }` |
| `carnetConnu` | ce restaurant utilise le carnet commun (sinon tout reste sur l'appareil) |
| `appareil` | identifiant aléatoire de ce téléphone (pour ne pas se redire ses propres messages) |
| `salle.connexion` | session du compte (page de connexion) : jetons Supabase, identifiant, expiration. **Jamais le mot de passe** |
| `salle.acces-rapide` | ce téléphone a déjà servi à se connecter : le tiroir de connexion s'ouvre tout seul (la valeur est `1`) |

Quand le carnet commun est branché, `etat` est recalculé à partir du carnet, puis des actions en
attente rejouées par-dessus (`etatDepuisCarnet`). L'équipe (comptes, codes PIN) reste sur chaque
appareil pour l'instant.

## Sécurité

Le détail complet est dans [SECURITE.md](SECURITE.md). En résumé :

- La clé Mistral (`MISTRAL_API_KEY`) reste sur Vercel et n'est jamais envoyée au téléphone.
- Chaque appel serveur exige l'en-tête `X-Code-Acces`, qui doit être égal à `APP_CODE`.
- La réponse de l'IA passe par `nettoyer()`. Seuls les types d'actions connus sont gardés, avec des
  champs du bon type, 10 actions et 30 lignes au maximum, et des quantités entre 1 et 99.
- Tout texte affiché est échappé par React (jamais de `dangerouslySetInnerHTML`), ce qui évite
  l'injection de HTML.
- Base Supabase fermée aux clés publiques ; seule la fonction serveur, avec la clé secrète gardée
  dans Vercel, lit et écrit. Chaque opération reçue est revérifiée (`operationPropre`).
- Un plat signalé pour une allergie ne part jamais sans confirmation explicite, et seuls les postes
  qui ont le droit « Confirmer un plat malgré une allergie » peuvent la donner.
- Codes PIN hachés (PBKDF2), 6 chiffres pour un directeur, blocage après 5 échecs, code de
  secours à usage unique, verrouillage automatique, droits vérifiés à chaque action.
- Limite de débit sur l'API (30 appels par minute et par adresse).
- Journal de sécurité visible par le directeur.
- En-têtes de sécurité HTTP (`vercel.json`) et fichiers internes non publiés (`.vercelignore`).
