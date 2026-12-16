# Interface

Deux directions visuelles cohabitent :

- **la caisse** (`index.html`, `styles.css`, `src/`) imite une caisse de restaurant moderne : sombre,
  sobre et haut de gamme ;
- **l'accueil et la connexion** (`login.html`, `admin.html`, `login.css`) forment la vitrine de Salas :
  une page produit sombre (fond noir, texte blanc et gris, bouton bleu en pilule, cartes en verre ;
  section « Identité visuelle de l'accueil » plus bas).

## Direction visuelle de la caisse : les règles

Ces règles valent pour **la caisse** seulement.

- **Sobre** : fond presque noir, texte blanc cassé. Il n'y a qu'un seul « bouton principal » visible
  à la fois, en blanc cassé sur fond sombre.
- **Pas de style « IA générique »** : pas de dégradés, d'émojis, de halos lumineux, de verre dépoli,
  ni de violet ou de couleurs vives partout. Les icônes sont de simples traits SVG.
- **La couleur porte une information** : rouge = allergie ou danger, orange = en attente ou à
  préciser, vert = prêt. Les tuiles de la carte ont des teintes **sourdes**, une par catégorie.
- **Lisibilité en service** : grandes zones tactiles, chiffres alignés (`.num`), texte court.
- **Formes** : cartes arrondies (`--rayon-carte`, 14 px), onglets et boutons d'en-tête en pilule,
  boutons ronds pour le micro, le clavier et les − / +.
- **Seule touche de couleur décorative** : l'onde du micro, en deux traits fins (`--onde-1` orange
  sourd à gauche, `--onde-2` bleu-violet à droite), sans halo ni flou. Elle ondule pendant
  l'enregistrement.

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

Les teintes des catégories sont les classes `.t0` à `.t9` de `styles.css`. `src/outils.js` (`teinte`) les attribue
dans l'ordre d'apparition des catégories dans la carte (fonction `teinte`).

**Aucun style en ligne** : ni bloc `<style>` dans la page, ni attribut `style="…"` dans le HTML
produit par les composants React (ni `style={…}`). La politique de sécurité (CSP) les bloque. Tout passe par une classe de
`styles.css` (par exemple `.pleine` pour occuper toute la largeur d'une grille).

## Identité visuelle de l'accueil et de la connexion (0.10.0)

Idée : une **page produit sombre**, calme et lisible, comme on en voit chez les grandes marques
d'électronique. Le style d'une page produit Apple a servi de référence (fond noir, grands titres
blancs, texte gris, grandes cartes arrondies, bouton bleu en pilule) ; rien n'en est copié : ni
police, ni image, ni nom. Une première direction « télémétrie orange » a été écartée avant la sortie.

| Élément | Valeur | Où |
|---|---|---|
| Fond | noir pur `#000` (rien d'autre : ni grille, ni grain) | `--fond` |
| Texte | blanc `#f5f5f7`, gris `#a1a1a6` (lecture) et `#86868b` (secondaire) | `--blanc`, `--doux`, `--tres-doux` |
| Accent | bleu : `#0071e3` pour les boutons, `#2997ff` pour le texte, les traits et les points | `--bleu`, `--bleu-vif` |
| États | vert `#30d158` = terminé, orange `#ff9f0a` = à confirmer, rouge `#ff453a` = erreur | `--vert`, `--orange`, `--rouge` |
| Cartes | verre : `rgba(29,29,31,.72)`, flou 20 px, bord `rgba(255,255,255,.1)`, arrondi 20 à 28 px | `--verre`, `--verre-bord` |
| Police | Inter 400 / 500 / 600 / 700, titres en 600 avec lettres resserrées, jamais de capitales | `--texte` |
| Boutons | pilules (`980px`) bleues ; lien d'action à chevron (« Lancer la démo › ») | `.pilule`, `.lien-fleche` |

- La police est **embarquée** (paquet `@fontsource/inter`, copié par Vite dans `dist/assets`) : la
  page ne charge rien d'un autre site (la CSP l'interdirait, et un script d'un tiers sur une page de
  mot de passe serait un risque).
- Le moniteur et la maquette 3D sont des **décors** : ils sont cachés aux lecteurs d'écran
  (`aria-hidden`). Les textes des trois chapitres restent dans la page, lisibles sans 3D ni JavaScript.
- Champs de 56 px, texte de 17 px (iOS ne zoome pas la page), boutons de 52 à 56 px, marges de
  sécurité (`env(safe-area-inset-*)`), hauteur `svh` : la page est pensée pour **Safari sur iPhone**
  (écran visible d'environ 390 × 664 px avec les barres).
- Le réglage « Réduire les animations » est respecté : onde figée, texte instantané, scène dessinée
  seulement quand elle change, tiroir sans glissement, démo en trois arrêts sur image.

## Les écrans

**Accueil et connexion** (`login.html`, 0.10.0, JavaScript simple sans React ; détail dans
[CONNEXION.md](CONNEXION.md)) :
- *Barre du haut* (verre sombre) : monogramme, « Salas » et, dessous, le nom du chapitre en cours
  (`#nav-section`, mis à jour par `login.js`), puis la section de la suite en cours ; liens
  Fonctionnement / Avantages / Démo / Essai gratuit (sur téléphone : seulement « Essai gratuit »), pilule
  bleue « Accès équipe ».
  La version (`package.json`) est au bas du tiroir de connexion. (Le panneau « Sécurité » a été
  retiré en 0.10.1 : la sécurité est documentée pour l'équipe, pas affichée aux clients.)
- *Fond* : la maquette 3D (`scene3d.js`, Three.js) sur le noir : la salle (bar, cuisine et passe,
  tables 03, 07, 09, 12, 14), lignes de liaison et flux lumineux, brouillard, poussière, léger effet de profondeur à la souris (au gyroscope sur Android).
- *Colonne de gauche* : le moniteur « Sala Voice & Flux » marqué **SIMULATION** (onde vocale,
  transcription qui se tape, journal qui défile), puis « Chaque serveur a son copilote. », le rail
  des trois chapitres, le texte du chapitre en cours, trois mesures et les boutons « Lancer la démo »
  et « Accès équipe ». Sur téléphone, tout s'empile : moniteur, fenêtre 3D, texte.
- *Le défilement raconte un service* en trois chapitres (un seul nombre, la progression p de 0 à 1,
  pilote la 3D, le moniteur et le rail) :
  1. **Commande vocale** : le serveur, casque sur la tête, entre dans la salle et marche jusqu'à la
     table 12 (« Serveur A · vers la table 12 »), écoute le client (« prise de commande »), puis
     dicte dans son casque « Table 12, deux entrecôtes saignantes… » : des ondes bleues partent de
     lui. La commande est reçue, l'allergie citée est à confirmer, puis tout part au bar et en
     cuisine. Il ne porte rien tant qu'il n'est pas passé prendre le plateau ;
  2. **Bar et cuisine synchronisés** : la caméra zoome sur la passe, les bons partent, « Prêt » passe
     en bleu ;
  3. **Un seul trajet** : « 12, prête en cuisine » dans l'oreillette, le serveur prend le plateau
     et l'apporte ; l'image « Sans Salas » (zigzag) puis « Avec Salas » (un seul trajet).
- *La suite de la page* (0.11.0) : après l'histoire, une lecture classique sur fond noir qui recouvre
  la maquette 3D (la 3D et le moniteur se mettent alors au repos). Cinq sections ; chacune donne son
  nom à la barre du haut (`data-section`) et ses éléments apparaissent en douceur au défilement
  (`.revele`, sauf avec « Réduire les animations ») :
  1. **Le problème** : « En plein service, le serveur passe sa soirée à courir. » et quatre cartes
     (allers-retours pour rien, bons mal lus, allergies qui se perdent, épuisés appris trop tard) ;
  2. **La solution** : « Le serveur parle. Salas fait le reste. » et trois piliers (à la voix,
     vérifié, partagé) ;
  3. **Étapes** : six cartes, chacune avec un petit dessin animé (SVG + `login.css`) : le serveur
     dicte (onde), Salas comprend (la phrase devient « Table 12 », « 2 × entrecôte »,
     « saignante »), Salas vérifie (allergie puis coche verte), le bon part au bar et en cuisine,
     le serveur est prévenu (« 12 · prête en cuisine »), l'addition se remplit (« Payée ») ;
  4. **Avantages** : « Plus de clients servis, avec la même équipe. », trois cartes (restaurant,
     serveur, cuisine et bar) et un encadré **« En préparation »** : le lien avec le logiciel de
     stock, annoncé comme à venir ;
  5. **Essai gratuit** : l'offre de lancement (essai gratuit, installation offerte à vie pour les
     premiers restaurants, hébergé en Europe) et le formulaire « Demander un essai » : restaurant,
     nom, e-mail, puis téléphone, ville, couverts et message facultatifs, case d'accord, bouton bleu,
     et le texte sur les données personnelles. Une erreur s'affiche sous le formulaire et place le
     curseur dans le champ à corriger ; après l'envoi, « Merci, c'est noté. » avec une coche verte.
  Puis un pied de page : « Revoir le service », « Accès équipe », la version.
  Les dessins attendent que leur étape soit à l'écran ; avec « Réduire les animations », ils sont
  posés directement dans leur état final.
- *Démo* : « Lancer la démo » fait défiler la page toute seule (30 s). Un geste (molette, doigt,
  clavier) ou « Accès équipe » arrête la démo. À la fin : « Démo terminée », « Rejouer » et
  « Accès équipe ».
- *Tiroir de connexion* (en verre ; feuille du bas sur téléphone, carte au centre sur ordinateur) : « Bon
  service. », e-mail, mot de passe avec « Afficher », bouton bleu « Se connecter » (roue et
  « Connexion sécurisée… » pendant l'appel), « Mot de passe oublié ? », et au bas « Salas, version … ».
- *Écran « Reconnexion… »* pendant la vérification d'une session déjà ouverte ; sur un téléphone déjà
  utilisé pour se connecter, le tiroir s'ouvre tout seul.
- *Sans WebGL* (vieux téléphone, accélération coupée) : pas de 3D, tout le reste marche, et Three.js
  n'est pas téléchargé.
- *Pas de chiffre inventé* : les trois mesures sont qualitatives (« À la voix », « Confirmées »,
  « Salle · Bar · Cuisine »). Pour afficher un chiffre (une latence, un temps gagné), il faut une
  valeur **mesurée** : la remplacer dans `<dl class="mesures">` de `login.html`.
- Le script ne pose aucun style : il change des classes (`scene-prete`, `defile`, `demo`, `sortie`,
  `verification`, `actif`, `ouvert`) et des attributs.

**Espace responsable** (`admin.html`) : même univers que l'accueil (fond noir, carte en verre) ; une carte avec « Bonjour, prénom », la liste de ce qui arrive bientôt, « Ouvrir la caisse »
et « Se déconnecter ».

**Connexion de la caisse** (écran plein, à chaque ouverture de l'appli) :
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

**Barre du haut** : « Assistant de salle » avec, dessous, un point vert « Service du jour » ;
les onglets dans une **commande segmentée en pilule** (l'onglet actif est une pilule plus claire) ;
le bouton pilule **« Oreillette »** (casque ; barré et grisé quand l'oreillette est coupée) ;
l'horloge (masquée sur téléphone) ; la personne connectée (nom et poste avec un cadenas, ou un
rond avec ses initiales sur téléphone). Un appui sur la personne **verrouille** l'appli et revient
à l'écran de connexion. Les onglets affichés dépendent des droits du poste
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
1. *Rail* : les catégories de la carte. La catégorie active affiche son nombre de produits, par
   exemple « Entrées (3) ».
2. *Produits* : en titre « Entrées · 3 produits », et à droite un sélecteur **Tuiles / Liste**
   (choix gardé sur l'appareil ; par défaut Liste sur téléphone, Tuiles sinon).
   - *Liste* : une carte arrondie par produit, avec un trait fin de la teinte de la catégorie, le
     nom, la référence, et le prix à droite. Si le produit est déjà noté et pas encore envoyé pour
     la table affichée, le prix passe sous le nom et un compteur **− quantité +** apparaît à droite.
     « − » retire **un** exemplaire pas encore envoyé (action `annuler` avec `unite: true`),
     « + » en ajoute un.
   - *Tuiles* : les tuiles colorées de la catégorie, avec une pastille blanche qui indique la
     quantité à envoyer.
   - Dans les deux cas : un produit épuisé est grisé avec « Épuisé ». Une étiquette rouge apparaît
     si un allergène de la table affichée est concerné. Un appui sur le produit en ajoute 1. S'il y
     a plusieurs formats, une fenêtre demande lequel. S'il n'y a pas de table, une fenêtre propose
     d'en choisir ou d'en ouvrir une. Les produits sont des `div role="button"` (ils contiennent
     les boutons − et +) : Entrée et Espace marchent comme sur un bouton.
3. *Ticket* :
   - une **carte de la table** : « Choisir une table », les couverts et l'heure, et le bouton
     contour « + Ouvrir une table » (quand aucune table n'est choisie). Sans table : « Aucune table
     sélectionnée », avec l'aide « Touchez ou dites : « Table 52, 4 personnes » » ;
   - les allergies ;
   - les lignes « À envoyer » puis « Envoyé ». Les lignes identiques sont regroupées. La croix
     annule une ligne. « Préciser » choisit le format ;
   - « Total : 36,00 € » avec, dessous, le nombre d'articles et le lien « Tout annuler » (deux
     appuis), ou l'aide quand aucune table n'est choisie ;
   - les boutons « Fermer la table » (deux appuis), « Addition » (dès qu'un article est envoyé),
     « Allergie vérifiée » (seulement si besoin) et « Envoyer (n) » ;
   - le **dock du micro** : un gros bouton rond au centre de l'onde (maintenir pour parler ; il
     devient rouge pendant l'écoute), « Maintenir pour parler », le statut (« Compris en 824 ms »
     avec une coche), la dernière phrase entendue, et à droite le bouton rond du clavier (« Taper
     une phrase… ») qui affiche ou masque la saisie au clavier.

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
| ≤ 860 px (téléphone) | une seule colonne, comme une appli : en-tête, onglets en pilule sur une 2ᵉ ligne, carte de la table, catégories en onglets soulignés qui défilent, produits en liste. En bas, **collés à l'écran** (`position: sticky`) : la barre du total (avec « Ouvrir une table » à droite, ou les boutons de la table sur leur propre ligne) puis le dock du micro aux coins arrondis. Le panneau du ticket utilise `display: contents` pour que ses parties se placent dans cet ordre |

## Où modifier quoi

Depuis 0.8.0, l'écran est construit avec **React** (dossier `src/`, compilé par Vite). Le style ne
change pas : tout reste dans `styles.css`, avec les mêmes classes. React échappe tout texte affiché
tout seul ; **ne jamais utiliser `dangerouslySetInnerHTML`** ni la propriété `style={…}`
(la CSP interdit les styles en ligne : utiliser une classe).

| Je veux changer… | Fichier | Endroit |
|---|---|---|
| une couleur, une taille, un espacement | `styles.css` | variables `:root`, puis la section concernée |
| la barre du haut, les onglets, la pastille du carnet | `src/composants/BarreHaut.jsx` | `CONNEXIONS`, `ONGLETS` |
| ce qu'affiche une tuile ou une ligne de produit | `src/composants/Caisse.jsx` | `Produits` (modes `liste` et `tuiles`) |
| le ticket de la table, ses boutons | `src/composants/Ticket.jsx` | `Ligne`, `Ticket` |
| l'onde et le dock du micro | `src/composants/Micro.jsx` + `Icones.jsx` + `styles.css` | `.pt-voix`, `.dock`, `.onde`, `#btn-parler` |
| Salle, Bar, Cuisine, Carte | `src/composants/Pages.jsx` | `Salle`, `Bons`, `Carte` |
| les fenêtres (table, format, addition) | `src/composants/Fenetres.jsx` | `DialogueTable`, `DialogueFormat`, `DialogueAddition` |
| l'écran de connexion de la caisse | `src/composants/Depart.jsx` | `Installation`, `Pin`, `Secours`, `NouveauPin` |
| l'accueil : titre, textes des chapitres, mesures, tiroir de connexion | `login.html` | `.titre`, `.chapitre`, `.mesures`, `#tiroir` |
| la suite de l'accueil : problème, solution, étapes, avantages, offre, pied de page | `login.html` (+ `login.css`) | `#probleme`, `#solution`, `#etapes` (dessins `.illu-…`), `#avantages`, `#essai`, `.pied-page` |
| le formulaire d'essai : champs, règles, messages | `login.html`, `contact.js`, `login.js` | `#contact`, `verifierDemande`, `installerContact` |
| le récit : jalons du service, caméra, trajets, étiquettes, plan de la salle | `histoire.js` | `JALONS`, `CLES_CAMERA`, `MONDE`, `ROUTES`, `SEQUENCES` |
| le dessin 3D : couleurs, matières, brouillard, particules, étiquettes | `scene3d.js` | constantes en tête, `creerScene` |
| le moniteur : phrases dictées, lignes du journal | `hud.js` | `EVENEMENTS`, `AMBIANCE`, `DEMARRAGE` |
| l'apparence de l'accueil, du tiroir et de l'espace admin (couleurs, polices, tailles) | `login.css` | variables `:root`, `.hud`, `.titre`, `.tiroir`, `.carte` |
| ce que fait la page : défilement, démo, tiroir, messages d'erreur | `login.js`, `auth.js` | `installerHistoire`, `installerDemo`, `installerRevelation`, `creerTiroir`, `seConnecter`, `entrer`, `traduireErreur` |
| l'écran Équipe | `src/composants/Equipe.jsx` | `Statistiques`, `Reglages`, `JournalSecurite`, `DialogueCompte`, `DialoguePoste` |
| ce qui se passe quand on agit (règles, oreillette, carnet) | `src/service.js` | `executer`, `appliquerEtAnnoncer`, `annoncer`, `synchroniser` |
| une règle du service | `logique.js` | voir `docs/ACTIONS.md` |
| un droit, une catégorie d'écoute, les postes de départ | `comptes.js` | `DROITS`, `ECOUTES`, `equipeInitiale` |

**Pastille du carnet** (sous « Assistant de salle ») : verte « Service partagé », grise « Sur cet
appareil », ambre « Hors ligne · N en attente » (classes `.pastille-service.local` et
`.hors-ligne`). Dans Salle, chaque table affiche le nom de son serveur.
