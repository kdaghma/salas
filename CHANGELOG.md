# Historique des versions

Chaque modification ajoute une entrée **en haut** de ce fichier, avec ce qui change pour la
personne qui utilise l'appli, puis les fichiers touchés.

## 0.7.0 · 09/12/2026 · Nouvelle interface, pensée pour le téléphone

- Barre du haut : titre avec « Service du jour » (point vert), onglets en **pilule**, bouton
  pilule « Oreillette » (barré quand elle est coupée), initiales de la personne connectée sur
  téléphone.
- Service, sur téléphone : **carte de la table** en haut (« Choisir une table », « + Ouvrir une
  table »), catégories en onglets soulignés avec le nombre de produits, **produits en liste** avec
  le prix à droite.
- **Compteur − 1 +** sur un produit déjà noté : « − » retire un seul exemplaire pas encore envoyé,
  « + » en ajoute un.
- Sélecteur **Tuiles / Liste** pour l'affichage des produits.
- En bas de l'écran du téléphone, toujours visibles : le **total** et ses boutons, puis le **dock
  du micro** (gros bouton rond au centre d'une onde fine, statut « Compris en … ms », dernière
  phrase entendue, bouton rond du clavier).
- Le même style s'applique à la version tablette et PC.
- 1 nouveau test (34 au total).
- Fichiers : `index.html`, `styles.css`, `app.js`, `logique.js`, `tests/test.mjs`,
  `docs/INTERFACE.md`, `docs/ACTIONS.md`, `CLAUDE.md`, `package.json`.

## 0.6.0 · 09/12/2026 · Addition, statistiques, code de secours et sécurité renforcée

**Service**
- **Addition et encaissement** : bouton « Addition » dans le ticket. La fenêtre détaille la note,
  le total et les couverts ; « Carte », « Espèces » ou « Autre » encaisse puis ferme la table.
  Refusé tant qu'il reste des articles non envoyés. Nouveau droit **« Éditer l'addition et
  encaisser »** (donné automatiquement aux postes qui pouvaient fermer une table).
- **Correction à la voix** : « non, pas un mojito, un spritz » retire le dernier mojito noté et
  commande le spritz (nouvelle action `remplacer`). Sans numéro, la correction porte sur la table
  affichée.
- **Vocabulaire du restaurant** : le directeur note les surnoms de l'équipe (« la maison =
  Côtes-du-rhône ») dans Équipe → Réglages. L'IA s'en sert pour comprendre.
- **Export du service** en CSV (journal et encaissements), pour un tableur : onglet Carte ou
  Équipe. « Nouveau service » rappelle d'exporter avant d'effacer.
- L'onglet Salle affiche le total encaissé.

**Directeur (onglet Équipe)**
- **Statistiques du service** : chiffre d'affaires, ticket moyen, par couvert, par moyen de
  paiement, temps moyen de préparation au bar et en cuisine, produits les plus demandés, ruptures.
- **Journal de sécurité** : connexions, codes PIN faux, blocages, verrouillages automatiques,
  changements d'équipe et de réglages, utilisation du code de secours.
- **Verrouillage automatique** après 2 à 60 minutes sans utilisation (15 par défaut, « Jamais »
  possible pour une tablette fixe).

**Sécurité** (voir `docs/SECURITE.md`)
- **Code de secours** du directeur : 12 caractères, affiché une seule fois à l'installation, haché
  comme un code PIN, utilisable une seule fois, soumis au même blocage que le code PIN. Il permet de
  choisir un nouveau code PIN en cas d'oubli. Régénérable dans Équipe → Réglages.
- **Code PIN du directeur à 6 chiffres** obligatoire. Un directeur qui a encore un code à 4
  chiffres doit en choisir un nouveau à sa prochaine connexion.
- **Limite de débit sur l'API** (faille 106) : 30 appels par minute et par adresse
  (`LIMITE_PAR_MINUTE`), réponse 429 au-delà.
- **CSP sans `unsafe-inline`** : tous les styles sont dans `styles.css`, aucun style en ligne.
- **Export protégé contre l'injection de formules** (une case qui commence par `=`, `+`, `-`, `@`
  est neutralisée).
- **Correction** : une action vide ou de type `constructor` faisait planter le contrôle des droits.
- 9 nouveaux tests (33 au total).
- Fichiers : `styles.css` (nouveau), `index.html`, `app.js`, `logique.js`, `comptes.js`,
  `api/_commun.js`, `api/comprendre.js`, `api/transcribe.js`, `vercel.json`, `tests/test.mjs`,
  `docs/*`, `README.md`, `CLAUDE.md`, `package.json`.

## 0.5.0 · 08/12/2026 · Comptes de l'équipe, droits, écoute et sécurité

**Comptes**
- Connexion à chaque ouverture : on touche son nom puis on tape son code PIN sur un pavé numérique.
  Le cadenas en haut à droite verrouille l'appli pour changer d'utilisateur.
- Premier lancement : création du compte directeur (nom, code PIN, code d'accès du serveur).
- Nouvel onglet **Équipe**, réservé au directeur : créer, modifier ou supprimer des comptes ; créer
  des types de poste personnalisés (Sommelier, Runner…) ; choisir pour chaque poste **ce qu'il a le
  droit de faire** (10 droits) et **ce qu'il entend dans l'oreillette** (8 catégories) ; régler le
  code d'accès du serveur.
- Postes fournis : Directeur (tous les droits, non modifiable), Responsable de salle, Serveur,
  Barman, Cuisinier.
- Chaque poste ne voit que ses onglets et ses boutons. Une demande vocale interdite répond « … : non
  autorisé pour Barman ».
- L'envoi annonce les nouveaux bons (« Nouveau bon bar, table 52 : 2 Mojito. ») aux postes qui
  écoutent le bar ou la cuisine.
- Le journal note qui a fait chaque action.

**Sécurité** (voir `docs/SECURITE.md`)
- Codes PIN hachés (PBKDF2, sel aléatoire), blocage après 5 échecs, codes trop simples refusés.
- Correction d'une faille de **pollution de prototype** : un numéro de table `__proto__` pouvait
  corrompre l'état. Les numéros de table sont maintenant validés.
- Quantités, couverts et textes bornés ; textes envoyés à l'IA nettoyés.
- Serveur : code d'accès comparé en temps constant, taille des requêtes limitée, formats audio
  filtrés, détail des erreurs Mistral retiré des réponses (gardé dans les journaux Vercel).
- En-têtes de sécurité HTTP (`vercel.json`) : CSP, anti-iframe, HSTS, micro réservé au site.
- `.vercelignore` : documentation, tests et notes ne sont plus publiés en ligne.
- 11 nouveaux tests (24 au total), dont 4 tests d'attaques.
- Fichiers : `comptes.js` (nouveau), `app.js`, `index.html`, `logique.js`, `api/_commun.js`,
  `api/comprendre.js`, `api/transcribe.js`, `tests/test.mjs`, `vercel.json` (nouveau),
  `.vercelignore` (nouveau), `docs/*`, `README.md`, `CLAUDE.md`.

## 0.4.0 · 08/12/2026 · Documentation

- Ajout du dossier `docs/` : architecture, catalogue des actions, interface, maintenance.
- Ajout de ce fichier d'historique et de `CLAUDE.md` (règles de maintenance du projet).
- Fichiers : `docs/*`, `CHANGELOG.md`, `CLAUDE.md`, `README.md`.

## 0.3.0 · 07/12/2026 · Tout annuler sur une table

- Nouvelle action vocale `annuler_tout` : « on annule tout pour la 52 », « vide la 52 », « les
  clients de la 52 sont partis ». Elle vide toute la commande (à envoyer et envoyée) et retire tous
  les bons de la table au bar et en cuisine. La table reste ouverte, avec ses couverts et ses
  allergies.
- Sans numéro de table, l'appli demande « pour quelle table ? » : elle ne vide jamais une table au
  hasard.
- À la main : lien « Tout annuler » sous le ticket, avec confirmation en deux appuis.
- Consigne Mistral précisée : « tout » sans nom de produit veut toujours dire `annuler_tout`.
- Nouveau test automatique (13 au total).
- Fichiers : `logique.js`, `api/comprendre.js`, `app.js`, `index.html`, `tests/test.mjs`, `README.md`.

## 0.2.0 · 07/12/2026 · Nouveau design « caisse »

- Interface refaite, sombre, sobre et haut de gamme : catégories à gauche, tuiles produits au
  centre, ticket de la table à droite.
- Ajout à la main d'un produit en touchant sa tuile, avec choix du format (bouteille / verre) dans
  une fenêtre.
- Choix et ouverture d'une table dans une fenêtre. Le ticket suit la dernière table dont on a parlé.
- Bandeau du dernier message et journal complet.
- Salle : une carte par table (total, allergies, état). Bar et cuisine : minutes d'attente par bon.
- L'oreillette ne lit que les messages importants pour une action faite au doigt.
- Version téléphone : le ticket et le micro en haut, puis les produits.
- Fichiers : `index.html`, `app.js`.

## 0.1.0 · 07/12/2026 · Jours 1 et 2

- Jour 1 : maintenir pour parler, voix → texte avec Voxtral.
- Jour 2 : texte → actions avec Mistral Small. Ouvrir une table, commander, envoyer, annuler une
  ligne, rupture et alternative, réapprovisionnement, allergies avec confirmation obligatoire.
- Écran à 5 onglets, mode classique à la main, import de la carte en CSV.
- 12 tests automatiques.
