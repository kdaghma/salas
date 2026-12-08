# Architecture

Comment l'application est construite, et où se trouve chaque chose.

## Vue d'ensemble

```
Téléphone / tablette (navigateur)                     Vercel (serveur)              Mistral
─────────────────────────────────                     ────────────────              ───────
 Connexion : nom + code PIN (comptes.js)
 [Maintenir pour parler]
   micro → audio  ───────────────────────────────►  api/transcribe.js  ───────►  Voxtral (voix → texte)
                  ◄───────────────── texte ───────
 texte + carte + tables  ────────────────────────►  api/comprendre.js  ───────►  Mistral Small (texte → JSON)
                  ◄──────────────── actions ──────
 comptes.js retire les actions interdites pour ce poste
 logique.js applique les actions (règles du service)
 app.js met à jour l'écran + oreillette, filtrée selon ce que ce poste doit entendre
 localStorage garde l'état sur l'appareil
```

Principe central : **l'IA ne décide de rien**. Elle traduit seulement une phrase en actions JSON.
Toutes les règles (allergies, ruptures, envoi, annulation) sont dans `logique.js`. Ce fichier est
prévisible et couvert par des tests automatiques.

## Fichiers

| Fichier | Rôle | Dépend de |
|---|---|---|
| `index.html` | Structure de l'écran (aucun style en ligne) | `styles.css`, `app.js` |
| `styles.css` | Toute la feuille de style | — |
| `app.js` | Micro, appels serveur, affichage, gestes à la main, stockage local | `logique.js` |
| `logique.js` | Règles du service. Sans navigateur ni IA, testable seul | — |
| `comptes.js` | Comptes, types de poste, droits, écoute, règles des codes PIN. Testable seul | — |
| `api/transcribe.js` | Fonction serveur : audio → texte (Voxtral) | `api/_commun.js` |
| `api/comprendre.js` | Fonction serveur : texte → actions JSON (Mistral Small) + filtrage de la réponse (`nettoyer`) | `api/_commun.js` |
| `api/_commun.js` | Vérification du code d'accès et de la clé, limite de débit, taille des requêtes, erreurs génériques. Le `_` empêche Vercel d'en faire une adresse publique | — |
| `carte-exemple.csv` | Carte de 20 produits pour tester | — |
| `tests/test.mjs` | Tests automatiques (`node tests/test.mjs`) | `logique.js`, `comptes.js`, `api/comprendre.js` |
| `vercel.json` | En-têtes de sécurité HTTP (CSP, anti-iframe…) | — |
| `.vercelignore` | Fichiers jamais publiés (docs, tests, `.md`, `.env`) | — |
| `docs/` | Cette documentation | — |
| `CHANGELOG.md` | Historique des versions | — |

Il n'y a ni framework ni étape de compilation : les fichiers sont servis tels quels.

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
une copie (`structuredClone`) et renvoient le nouvel état. `app.js` remplace alors `etat` par ce
nouvel état.

## Les messages

Chaque action renvoie des messages `{ priorite, texte, categorie }` :

| Priorité | Sens | Exemples | Affichage |
|---|---|---|---|
| 1 | Critique | allergie | rouge, dit en premier |
| 2 | Urgent | rupture, plat prêt, question, annulation | orange |
| 3 | Normal | table ouverte, commande notée | gris |

La **catégorie** décide qui l'entend : `commande`, `allergie`, `rupture`, `annulation`,
`bon_bar`, `bon_cuisine`, `pret_bar`, `pret_cuisine`, `systeme`. Chaque type de poste a sa liste
d'écoute, réglée par le directeur. `systeme` (refus de droit, phrase non comprise) est toujours
entendu.

Les messages sont triés par priorité. L'oreillette dit les 3 premiers **parmi ceux que le poste
entend**. Pour une action faite **au doigt**, elle ne dit en plus que les priorités 1 et 2
(`annoncer(…, { manuel: true })`). Le journal à l'écran montre tout.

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

Limite actuelle : les données restent **sur un seul appareil**. Le partage entre téléphones est prévu
au jour 3 (Supabase).

## Sécurité

Le détail complet est dans [SECURITE.md](SECURITE.md). En résumé :

- La clé Mistral (`MISTRAL_API_KEY`) reste sur Vercel et n'est jamais envoyée au téléphone.
- Chaque appel serveur exige l'en-tête `X-Code-Acces`, qui doit être égal à `APP_CODE`.
- La réponse de l'IA passe par `nettoyer()`. Seuls les types d'actions connus sont gardés, avec des
  champs du bon type, 10 actions et 30 lignes au maximum, et des quantités entre 1 et 99.
- Tout texte affiché passe par `esc()` dans `app.js`, ce qui évite l'injection de HTML.
- Un plat signalé pour une allergie ne part jamais sans confirmation explicite, et seuls les postes
  qui ont le droit « Confirmer un plat malgré une allergie » peuvent la donner.
- Codes PIN hachés (PBKDF2), 6 chiffres pour un directeur, blocage après 5 échecs, code de
  secours à usage unique, verrouillage automatique, droits vérifiés à chaque action.
- Limite de débit sur l'API (30 appels par minute et par adresse).
- Journal de sécurité visible par le directeur.
- En-têtes de sécurité HTTP (`vercel.json`) et fichiers internes non publiés (`.vercelignore`).
