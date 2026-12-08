# Interface

L'écran imite une caisse de restaurant moderne : sombre, sobre et haut de gamme.

## Direction visuelle : les règles

- **Sobre** : fond presque noir, texte blanc cassé. Il n'y a qu'un seul « bouton principal » visible
  à la fois, en blanc cassé sur fond sombre.
- **Pas de style « IA générique »** : pas de dégradés, d'émojis, de halos lumineux, de verre dépoli,
  ni de violet ou de couleurs vives partout. Les icônes sont de simples traits SVG.
- **La couleur porte une information** : rouge = allergie ou danger, orange = en attente ou à
  préciser, vert = prêt. Les tuiles de la carte ont des teintes **sourdes**, une par catégorie.
- **Lisibilité en service** : grandes zones tactiles, chiffres alignés (`.num`), texte court.

Toutes les couleurs sont des variables CSS en haut de `styles.css` :

| Variable | Valeur | Usage |
|---|---|---|
| `--fond` | `#0c0c0d` | fond de page |
| `--surface` / `-2` / `-3` | `#141416` / `#1b1b1e` / `#242428` | panneaux, boutons |
| `--ligne` | `#2a2a2e` | séparateurs |
| `--texte` / `--doux` / `--tres-doux` | `#ededeb` / `#8d8d92` / `#5e5e63` | texte principal, secondaire, discret |
| `--alerte` | `#e5484d` | allergie, danger |
| `--attente` | `#d6a34a` | à envoyer, à préciser, compteur |
| `--pret` | `#4fae6a` | prêt |
| `--rayon` | `6px` | arrondi commun |

Les teintes des catégories sont les classes `.t0` à `.t9` de `styles.css`. `app.js` les attribue
dans l'ordre d'apparition des catégories dans la carte (fonction `teinte`).

**Aucun style en ligne** : ni bloc `<style>` dans la page, ni attribut `style="…"` dans le HTML
produit par `app.js`. La politique de sécurité (CSP) les bloque. Tout passe par une classe de
`styles.css` (par exemple `.pleine` pour occuper toute la largeur d'une grille).

## Les écrans

**Connexion** (écran plein, à chaque ouverture de l'appli) :
- *Première installation* (aucun compte) : nom, code PIN de 6 chiffres deux fois, code d'accès du
  serveur. Crée le compte directeur, puis affiche une seule fois le **code de secours**
  (`XXXX-XXXX-XXXX`, encadré en pointillés) avec le bouton « J'ai noté le code ».
- *Qui prend le service ?* : une carte par personne (nom et type de poste).
- *Code PIN* : pavé numérique 3 × 4 avec des points de saisie. Le clavier physique marche aussi
  (chiffres, Retour arrière, Entrée). Pour un directeur, un lien discret « Code PIN oublié ? ».
- *Code PIN oublié* : code de secours, nouveau code PIN deux fois. Après réussite, le nouveau code
  de secours s'affiche, puis la session s'ouvre.
- *Nouveau code PIN* : s'affiche pour un directeur qui a encore un code à 4 chiffres.
- Verrouillage automatique : après le délai choisi par le directeur sans toucher l'écran, retour à
  *Qui prend le service ?*

**Barre du haut** : nom, onglets, interrupteur « Oreillette », horloge, et la personne connectée
(nom et poste, avec un cadenas). Un appui sur la personne **verrouille** l'appli et revient à
l'écran de connexion. Les onglets affichés dépendent des droits du poste
(`vuesAutorisees` dans `comptes.js`) :

| Onglet | Visible si le poste peut… |
|---|---|
| Service | commander, envoyer ou annuler |
| Salle | commander, envoyer ou fermer une table |
| Bar / Cuisine | marquer les bons prêts du bar / de la cuisine |
| Carte | importer la carte ou déclarer une rupture |
| Équipe | directeur uniquement |

Les boutons d'une action interdite sont masqués : croix d'annulation, « Tout annuler »,
« Envoyer », « Fermer la table », « Allergie vérifiée », « Prêt », « Épuisé », import de la carte. Les onglets Bar et Cuisine affichent le nombre de bons à préparer.

**Bandeau** (sous la barre) : dernier message du service, en couleur selon sa priorité. Un appui
ouvre le **journal** complet.

**Service** (la caisse), en 3 colonnes :
1. *Rail* : les catégories de la carte.
2. *Tuiles* : les produits de la catégorie (nom, formats, référence, prix). Un produit épuisé est
   grisé avec « Épuisé ». Une étiquette rouge apparaît si un allergène de la table affichée est
   concerné. Un appui ajoute 1 produit à la table. S'il y a plusieurs formats, une fenêtre demande
   lequel. S'il n'y a pas de table, une fenêtre propose d'en choisir ou d'en ouvrir une.
3. *Ticket* :
   - le sélecteur de table, avec les couverts et l'heure d'ouverture ;
   - les allergies ;
   - les lignes « À envoyer » puis « Envoyé ». Les lignes identiques sont regroupées. La croix
     annule une ligne. « Préciser » choisit le format ;
   - le nombre d'articles et le lien « Tout annuler » (deux appuis) ;
   - le total ;
   - les boutons « Fermer la table » (deux appuis), « Addition » (dès qu'un article est envoyé),
     « Allergie vérifiée » (seulement si besoin) et « Envoyer (n) » ;
   - la saisie au clavier et le grand bouton « Maintenir pour parler ».

**Addition** (fenêtre) : les lignes regroupées avec leur prix, le nombre d'articles et de
couverts, le total, puis trois boutons « Carte » (principal), « Espèces », « Autre ». Si des
articles ne sont pas encore envoyés, un message orange l'explique et les boutons sont désactivés.

**Salle** : en titre, le nombre de tables et de couverts, et le total encaissé (postes qui peuvent
encaisser). Une carte par table ouverte, avec le numéro, le total, les couverts, et les états
(allergie, lignes à envoyer, bons en préparation, servie). Un appui ouvre la table dans Service.

**Bar / Cuisine** : les bons, avec la table, l'heure et les minutes d'attente (en orange au-delà de
15 minutes). Le bouton « Prêt » prévient le serveur dans l'oreillette.

**Carte** : import CSV, carte d'exemple, « Exporter le service (CSV) », « Nouveau service »
(efface tout sauf la carte, deux appuis, le second rappelle d'exporter), et la liste des produits avec un bouton Épuisé / Remettre en vente.

**Équipe** (directeur uniquement) :
- *Comptes* : la liste des comptes et un bouton « Modifier » par compte (nom, type de poste,
  nouveau code PIN, supprimer en deux appuis). Bouton « Ajouter un compte ».
- *Types de poste* : une carte par type, avec ses droits et ce qu'il entend. « Modifier » ouvre une
  fenêtre à cases à cocher. Bouton « Nouveau type de poste ».
- *Statistiques du service* : tuiles chiffre d'affaires, ticket moyen (et par couvert), moyens de
  paiement, préparation moyenne au bar et en cuisine, les plus demandés, les ruptures. Bouton
  « Exporter (CSV) ».
- *Réglages* : le code d'accès du serveur (`APP_CODE`) ; le verrouillage automatique (liste :
  Jamais, 2 à 60 minutes) ; le vocabulaire du restaurant (zone de texte, une ligne par mot) ; le
  code de secours (« Créer un nouveau code de secours », deux appuis).
- *Journal de sécurité* : les 60 derniers événements (heure, événement, détail, personne). Les
  échecs et blocages sont en orange.

**Fenêtres** (`<dialog>`) : choix de table, choix du format, addition, journal, compte, type de poste.

## Tailles d'écran

| Largeur | Mise en page |
|---|---|
| > 1180 px | 3 colonnes : rail 112 px, tuiles, ticket 384 px |
| 861 à 1180 px | 3 colonnes plus serrées : 96 px, tuiles, 340 px |
| ≤ 860 px (téléphone) | une seule colonne : le ticket et le micro en haut, puis les catégories en ligne horizontale, puis les tuiles. Les onglets passent sur une 2ᵉ ligne. Le mot « Oreillette » est masqué |

## Où modifier quoi

| Je veux changer… | Fichier | Endroit |
|---|---|---|
| une couleur, une taille, un espacement | `styles.css` | variables `:root`, puis la section concernée |
| la structure d'un écran | `index.html` | `<section id="vue-…">` |
| ce qu'affiche une tuile, une ligne, un bon | `app.js` | `rendreCaisse`, `ligneHTML`, `rendreBons`… |
| ce qui se passe quand on touche un bouton | `app.js` | partie « Interactions » (`addEventListener`) |
| une règle du service | `logique.js` | voir `docs/ACTIONS.md` |
| un droit, une catégorie d'écoute, les postes de départ | `comptes.js` | `DROITS`, `ECOUTES`, `equipeInitiale` |
| l'écran de connexion ou d'équipe | `index.html` + `app.js` | `#depart`, `#vue-equipe` ; parties « Connexion » et « Équipe » |
| l'addition, les statistiques | `app.js` + `logique.js` | `ouvrirAddition`, `rendreStats` ; `encaisser`, `statistiques` |
