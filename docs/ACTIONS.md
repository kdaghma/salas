# Les actions

Une **action** est l'unité de travail de l'application. Mistral transforme une phrase en une liste
d'actions. Un geste à l'écran crée lui aussi une action. Dans les deux cas, c'est
`appliquerActions()` dans `logique.js` qui l'exécute.

Avant d'être exécutée, chaque action passe par `filtrerActions()` (`comptes.js`) : si le poste de
la personne connectée n'a pas le droit nécessaire, l'action est retirée et l'oreillette dit
« … : non autorisé pour Barman ».

## Catalogue

| Type | Droit nécessaire | Champs | Phrases types | Effet |
|---|---|---|---|---|
| `ouvrir_table` | `commander` | `table`, `couverts` | « table 52, 4 personnes » | Crée la table si besoin et note les couverts |
| `commande` | `commander` | `table`, `lignes[]` (`produit_id`, `nom`, `quantite`, `format`, `modificateurs`) | « deux côtes de bœuf saignantes pour la 52 » | Ajoute des lignes « à envoyer ». Refuse un produit épuisé et propose une alternative. Pose la question du format si besoin. Signale les allergènes |
| `envoyer` | `envoyer` (+ `confirmer_allergie` si `confirmer`) | `table`, `confirmer` | « envoie la 52 », « envoie quand même » | Crée un bon bar et/ou cuisine. Refusé s'il reste un format à préciser ou une allergie non confirmée |
| `annuler` | `annuler` | `table`, `produit_id`, `nom` (+ `unite` depuis l'écran) | « annule le tartare de la 21 » | Retire **une** ligne de ce produit : d'abord parmi celles à envoyer, sinon parmi les envoyées (et alors du bon). Avec `unite: true` (bouton « − » de l'écran, jamais l'IA) : retire **un seul exemplaire**, et seulement parmi les articles pas encore envoyés |
| `annuler_tout` | `annuler_tout` | `table` | « on annule tout pour la 21 », « vide la 21 » | Vide **toute** la commande (à envoyer et envoyée) et retire tous les bons de la table. La table reste ouverte, avec ses couverts et ses allergies |
| `remplacer` | `commander` **et** `annuler` | `table`, `produit_id`, `nom` (l'ancien produit), `lignes[]` (le nouveau) | « non, pas un mojito, un spritz », « remplace le mojito de la 12 par un spritz » | Transformée en `annuler` (la ligne de l'ancien produit **la plus récente**) puis `commande`. Sans numéro de table, `src/service.js` utilise la table affichée |
| `rupture` | `ruptures` | `produit_id`, `nom` | « plus de côtes-du-rhône » | Marque le produit épuisé |
| `reappro` | `ruptures` | `produit_id`, `nom` | « côtes-du-rhône réapprovisionné » | Remet le produit en vente |
| `allergie` | `commander` | `table`, `allergenes[]` | « table 8, sans gluten » | Ajoute l'allergie et vérifie les plats déjà commandés |
| `inconnu` | — | — | phrase hors sujet | Message « Je n'ai pas compris » |

Hors actions, deux fonctions de `logique.js` sont appelées directement par l'écran :
- `marquerPret(etat, idBon)` : bouton « Prêt » au bar ou en cuisine (droit `bons_bar` ou
  `bons_cuisine`). Envoie au serveur le message « 52, prête en cuisine ».
- `fermerTable(etat, numero)` : bouton « Fermer la table » (droit `fermer_table`). Supprime la
  table et ses bons.
- `encaisser(etat, numero, mode)` : fenêtre « Addition » (droit `encaisser`). `mode` vaut
  `carte`, `especes` ou `autre` (`MODES_PAIEMENT`). Refusé s'il reste des articles non envoyés.
  Ajoute une ligne dans `etat.encaissements` (heure, table, montant, mode, articles, couverts,
  lignes vendues, auteur), note l'encaissement au journal puis ferme la table. L'encaissement ne
  se fait **pas** à la voix : toujours au doigt, après vérification de l'addition.
- `statistiques(etat)` et `exportCSV(etat)` : lecture seule, pour l'onglet Équipe et l'export.

L'envoi annonce aussi « Nouveau bon bar, table 52 : 2 Mojito. » (catégorie `bon_bar` ou
`bon_cuisine`), pour les postes qui écoutent les nouveaux bons.

## Règles de sécurité à ne jamais casser

1. **Allergie** : `envoyer` refuse tant qu'une ligne a une `alerte` sans `confirme`. Seul
   `confirmer: true` débloque l'envoi, et la confirmation est notée dans le journal.
2. **Droits** : aucune action ne contourne `filtrerActions()`. Un geste fait hors actions vérifie
   le droit lui-même (`autorise(...)` dans `src/service.js`). Le serveur du carnet revérifie la
   forme de chaque action reçue (`operationPropre` dans `api/_carnet.js`).
3. **Numéro de table** : Mistral ne doit jamais deviner un numéro absent de la phrase (consigne dans
   `INSTRUCTIONS`). Une action destructrice sans table (`annuler_tout`) demande « pour quelle table ? ».
   Un numéro de table invalide (`__proto__`, caractères spéciaux, plus de 12 caractères) est refusé.
4. **Format** : un produit à plusieurs formats sans format précisé ne peut pas partir.

## Ajouter une nouvelle action : la liste à suivre

1. **`logique.js`** : ajouter un `case "mon_action":` dans `appliquerActions()`. Il doit copier puis
   modifier l'état, appeler `dire(priorite, texte, categorie)` pour l'oreillette (catégorie : voir
   `ECOUTES` dans `comptes.js`) et `noter(type, detail)` pour le journal.
2. **`comptes.js`** : indiquer le ou les droits nécessaires dans `DROIT_ACTION` (une liste : tous
   sont exigés). Si c'est un nouveau droit, l'ajouter à `DROITS`, le donner aux types de poste
   concernés dans `equipeInitiale()`, puis **augmenter `VERSION_EQUIPE`** et ajouter dans
   `migrerEquipe()` la règle qui le donne aux équipes déjà installées.
3. **`api/comprendre.js`** :
   - ajouter le type dans `TYPES`, sinon `nettoyer()` le supprime ;
   - le décrire dans `INSTRUCTIONS` avec un exemple JSON et des phrases types ;
   - si l'action a un nouveau champ, l'ajouter dans `nettoyer()`.
4. **Interface (`src/composants/`)** : si l'action doit aussi exister à la main (mode classique),
   ajouter un bouton qui appelle `appliquerEtAnnoncer([{ type: "mon_action", … }])` (de
   `src/service.js`). L'action part alors aussi dans le carnet commun : si elle a un champ que
   l'IA ne donne pas (comme `unite`), l'ajouter dans `operationPropre` (`api/_carnet.js`), sinon
   le serveur le retire. Si elle est destructrice, demander
   un second appui pour confirmer, sans `confirm()` (il est bloquant sur iPhone). Masquer le
   bouton si `!autorise("mon_droit")`.
5. **`tests/test.mjs`** : ajouter un test sur l'effet attendu, sur `nettoyer()` et sur le refus pour
   un poste sans le droit.
6. **Sécurité** : relire la liste de contrôle de `docs/SECURITE.md`.
7. **Documentation** : compléter ce catalogue, `CHANGELOG.md` et la liste du `README.md`.
