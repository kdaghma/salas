# Historique des versions

Chaque modification ajoute une entrée **en haut** de ce fichier, avec ce qui change pour la
personne qui utilise l'appli, puis les fichiers touchés.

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
